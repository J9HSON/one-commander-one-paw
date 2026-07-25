import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AgentWebhookService } from "../src/service.ts";
import { GatewayStore } from "../src/store.ts";
import { buildTaskSpec, type TaskParameterCompiler } from "../src/task-contract.ts";
import type { AgentReplyEvent, McpToolCaller, ReplyEventDelivery } from "../src/types.ts";

const directories: string[] = [];

afterEach(() => {
	for (const directory of directories.splice(0)) {
		rmSync(directory, { recursive: true, force: true });
	}
});

function databasePath(): string {
	const directory = mkdtempSync(join(tmpdir(), "gateway-task-service-"));
	directories.push(directory);
	return join(directory, "gateway.sqlite");
}

async function waitFor(check: () => boolean): Promise<void> {
	const deadline = Date.now() + 2_000;
	while (!check()) {
		if (Date.now() >= deadline) {
			throw new Error("Timed out waiting for task service");
		}
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
}

class RecordingCompiler implements TaskParameterCompiler {
	readonly prompts: string[] = [];

	async compile(text: string) {
		this.prompts.push(text);
		return { kind: "go_to_place" as const, destination: "门口测试点" };
	}
}

class FollowCompiler implements TaskParameterCompiler {
	async compile() {
		return { kind: "follow_person" as const };
	}
}

class RecordingDelivery implements ReplyEventDelivery {
	readonly events: AgentReplyEvent[] = [];

	async deliver(event: AgentReplyEvent): Promise<void> {
		this.events.push(event);
	}
}

describe("AgentWebhookService task execution", () => {
	it("starts the official background follow tool and replies without inventing a MissionTask", async () => {
		const delivery = new RecordingDelivery();
		const calls: Array<{ name: string; arguments_: Readonly<Record<string, unknown>> }> = [];
		const store = new GatewayStore(databasePath());
		const service = new AgentWebhookService({
			store,
			taskCompiler: new FollowCompiler(),
			mcp: {
				async callTool(name, arguments_) {
					calls.push({ name, arguments_ });
					return "Found the person. Starting to follow.";
				},
			},
			replyClient: delivery,
		});
		service.start();

		service.acceptInstruction({
			instructionId: "instruction-follow-1",
			text: "跟着我",
		});
		await waitFor(() => delivery.events.length === 1);

		expect(calls).toEqual([
			{
				name: "follow_person",
				arguments_: {
					query: "the person closest to the center of the image",
				},
			},
		]);
		expect(delivery.events[0]?.text).toContain("画面中央的人");
		expect(store.getTaskBinding("instruction-follow-1")).toBeUndefined();
		await service.close();
	});

	it("does not reply on accepted or navigating and submits a duplicate instruction only once", async () => {
		const compiler = new RecordingCompiler();
		const delivery = new RecordingDelivery();
		const calls: string[] = [];
		let statusCalls = 0;
		let releaseCompletion: (() => void) | undefined;
		const completionAllowed = new Promise<void>((resolve) => {
			releaseCompletion = resolve;
		});
		let taskId = "";
		let taskJson = "";
		const mcp: McpToolCaller = {
			async callTool(name, arguments_) {
				calls.push(name);
				if (name === "start_task") {
					taskJson = String(arguments_.task_json);
					taskId = JSON.parse(taskJson).task_id as string;
					return JSON.stringify({
						accepted: true,
						task_id: taskId,
						state: "queued",
					});
				}
				if (name === "get_task_status") {
					statusCalls++;
					if (statusCalls === 1) {
						return JSON.stringify({
							task: JSON.parse(taskJson),
							state: "navigating",
							active: true,
						});
					}
					await completionAllowed;
					return JSON.stringify({
						task: JSON.parse(taskJson),
						state: "completed",
						active: false,
						result: {
							summary: "arrived",
							evidence_ids: [`arrival:${taskId}`],
						},
					});
				}
				throw new Error(`Unexpected tool ${name}`);
			},
		};
		const store = new GatewayStore(databasePath());
		const service = new AgentWebhookService({
			store,
			taskCompiler: compiler,
			mcp,
			replyClient: delivery,
			taskPollIntervalMs: 1,
			taskTimeoutMs: 1_000,
		});
		service.start();

		service.acceptInstruction({
			instructionId: "instruction-semantic-1",
			text: "去门口测试点",
		});
		service.acceptInstruction({
			instructionId: "instruction-semantic-1",
			text: "去门口测试点",
		});
		await waitFor(() => statusCalls >= 1);
		expect(delivery.events).toEqual([]);
		releaseCompletion?.();
		await waitFor(() => delivery.events.length === 1);

		expect(compiler.prompts).toEqual(["去门口测试点"]);
		expect(calls.filter((name) => name === "start_task")).toHaveLength(1);
		expect(delivery.events[0]?.text).toBe("任务已完成：已到达“门口测试点”。");
		expect(store.getTaskBinding("instruction-semantic-1")?.taskId).toBe(taskId);

		await service.close();
	});

	it("recovers a bound instruction by monitoring without calling start_task again", async () => {
		const path = databasePath();
		const instruction = {
			instructionId: "instruction-restart-1",
			text: "回到测试起点",
		};
		const firstStore = new GatewayStore(path);
		firstStore.acceptInstruction(instruction, false, "2026-07-25T00:00:00.000Z");
		firstStore.claimNextNormalInstruction();
		const task = buildTaskSpec(
			instruction,
			{ kind: "go_to_place", destination: "测试起点" },
			new Date("2026-07-25T00:00:01Z"),
		);
		firstStore.createTaskBinding(instruction.instructionId, task, "2026-07-25T00:00:01.000Z");
		firstStore.markTaskSubmitted(task.task_id, "2026-07-25T00:00:02.000Z");
		firstStore.close();

		const calls: string[] = [];
		const delivery = new RecordingDelivery();
		const compiler: TaskParameterCompiler = {
			compile: async () => {
				throw new Error("recovery must not recompile");
			},
		};
		const secondStore = new GatewayStore(path);
		const service = new AgentWebhookService({
			store: secondStore,
			taskCompiler: compiler,
			mcp: {
				async callTool(name) {
					calls.push(name);
					return JSON.stringify({
						task,
						state: "cancelled",
						active: false,
						terminal_reason: "operator cancelled task",
					});
				},
			},
			replyClient: delivery,
			taskPollIntervalMs: 1,
			taskTimeoutMs: 1_000,
		});

		service.start();
		await waitFor(() => delivery.events.length === 1);

		expect(calls).toEqual(["get_task_status"]);
		expect(delivery.events[0]?.text).toBe("任务已取消：operator cancelled task。");
		expect(secondStore.getTaskBinding(instruction.instructionId)?.compileStatus).toBe("terminal");
		await service.close();
	});
});
