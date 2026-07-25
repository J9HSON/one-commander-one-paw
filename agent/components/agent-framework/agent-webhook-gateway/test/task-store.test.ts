import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GatewayStore } from "../src/store.ts";
import { buildTaskSpec } from "../src/task-contract.ts";

function withStore(run: (store: GatewayStore) => void): void {
	const directory = mkdtempSync(join(tmpdir(), "gateway-task-store-"));
	const store = new GatewayStore(join(directory, "gateway.sqlite"));
	try {
		run(store);
	} finally {
		store.close();
		rmSync(directory, { recursive: true, force: true });
	}
}

describe("GatewayStore task bindings", () => {
	it("persists exactly one task for one processing instruction", () => {
		withStore((store) => {
			const instruction = {
				instructionId: "instruction-binding-1",
				text: "去门口测试点",
			};
			store.acceptInstruction(instruction, false, "2026-07-25T00:00:00.000Z");
			expect(store.claimNextNormalInstruction()).toEqual(instruction);
			const task = buildTaskSpec(
				instruction,
				{ kind: "go_to_place", destination: "门口测试点" },
				new Date("2026-07-25T00:00:01Z"),
			);

			const first = store.createTaskBinding(instruction.instructionId, task, "2026-07-25T00:00:01.000Z");
			const second = store.createTaskBinding(instruction.instructionId, task, "2026-07-25T00:00:02.000Z");

			expect(second).toEqual(first);
			expect(store.getTaskBinding(instruction.instructionId)?.taskId).toBe(task.task_id);
		});
	});

	it("keeps bound processing work recoverable but fails closed for unbound work", () => {
		withStore((store) => {
			const bound = {
				instructionId: "instruction-bound",
				text: "去门口测试点",
			};
			const unbound = {
				instructionId: "instruction-unbound",
				text: "没有绑定",
			};
			store.acceptInstruction(bound, false, "2026-07-25T00:00:00.000Z");
			store.acceptInstruction(unbound, false, "2026-07-25T00:00:00.000Z");
			expect(store.claimNextNormalInstruction()).toEqual(bound);
			const task = buildTaskSpec(
				bound,
				{ kind: "go_to_place", destination: "门口测试点" },
				new Date("2026-07-25T00:00:01Z"),
			);
			store.createTaskBinding(bound.instructionId, task, "2026-07-25T00:00:01.000Z");
			expect(store.claimNextNormalInstruction()).toEqual(unbound);

			store.recoverInterrupted("2026-07-25T00:00:02.000Z", "暂时无法完成此请求，请稍后重试。");

			expect(store.nextRecoverableTaskBinding()?.taskId).toBe(task.task_id);
			expect(store.nextDueReply(Date.now())?.event.instruction_id).toBe(unbound.instructionId);
		});
	});
});
