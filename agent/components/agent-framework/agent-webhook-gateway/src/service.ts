import type { GatewayStore, StoredTaskBinding } from "./store.ts";
import { buildTaskSpec, formatTerminalTaskReply, type TaskParameterCompiler } from "./task-contract.ts";
import { TaskMonitor } from "./task-monitor.ts";
import {
	type ExternalInstruction,
	FAILURE_REPLY_TEXT,
	FOLLOW_ACCEPTED_REPLY_TEXT,
	type McpToolCaller,
	type ReplyEventDelivery,
	STOP_ACCEPTED_REPLY_TEXT,
	type UserTextAgent,
} from "./types.ts";

export class InstructionConflictError extends Error {}

export interface AgentWebhookServiceOptions {
	store: GatewayStore;
	agent?: UserTextAgent;
	taskCompiler?: TaskParameterCompiler;
	mcp: McpToolCaller;
	replyClient: ReplyEventDelivery;
	retryBaseMs?: number;
	retryMaxMs?: number;
	taskPollIntervalMs?: number;
	taskTimeoutMs?: number;
	onBackgroundError?: (error: unknown) => void;
}

export class AgentWebhookService {
	private readonly store: GatewayStore;
	private readonly agent?: UserTextAgent;
	private readonly taskCompiler?: TaskParameterCompiler;
	private readonly mcp: McpToolCaller;
	private readonly taskMonitor: TaskMonitor;
	private readonly replyClient: ReplyEventDelivery;
	private readonly retryBaseMs: number;
	private readonly retryMaxMs: number;
	private readonly onBackgroundError: (error: unknown) => void;
	private agentDrainPromise?: Promise<void>;
	private stopDrainPromise?: Promise<void>;
	private deliveryPromise?: Promise<void>;
	private retryTimer?: NodeJS.Timeout;
	private taskAbortController = new AbortController();
	private closed = false;

	constructor(options: AgentWebhookServiceOptions) {
		if (Boolean(options.agent) === Boolean(options.taskCompiler)) {
			throw new Error("AgentWebhookService requires exactly one agent or taskCompiler");
		}
		this.store = options.store;
		this.agent = options.agent;
		this.taskCompiler = options.taskCompiler;
		this.mcp = options.mcp;
		this.taskMonitor = new TaskMonitor(options.mcp, {
			pollIntervalMs: options.taskPollIntervalMs,
			timeoutMs: options.taskTimeoutMs,
		});
		this.replyClient = options.replyClient;
		this.retryBaseMs = options.retryBaseMs ?? 1_000;
		this.retryMaxMs = options.retryMaxMs ?? 60_000;
		this.onBackgroundError = options.onBackgroundError ?? ((error) => console.error(error));
	}

	start(): void {
		this.store.recoverInterrupted(new Date().toISOString(), FAILURE_REPLY_TEXT);
		this.scheduleAgentDrain();
		this.scheduleStopDrain();
		this.scheduleDelivery();
	}

	acceptInstruction(instruction: ExternalInstruction): void {
		const stopPhrase = isStopPhrase(instruction.text);
		const result = this.store.acceptInstruction(instruction, stopPhrase, new Date().toISOString());
		if (result === "conflict") {
			throw new InstructionConflictError(
				`instruction_id ${instruction.instructionId} is already associated with different text`,
			);
		}
		if (result === "accepted") {
			if (stopPhrase) {
				this.scheduleStopDrain();
			} else {
				this.scheduleAgentDrain();
			}
		}
	}

	private scheduleAgentDrain(): void {
		if (this.closed || this.agentDrainPromise) {
			return;
		}
		this.agentDrainPromise = Promise.resolve()
			.then(async () => {
				while (!this.closed) {
					if (this.taskCompiler) {
						const recoverable = this.store.nextRecoverableTaskBinding();
						if (recoverable) {
							await this.monitorTaskBinding(recoverable, false);
							continue;
						}
					}
					const instruction = this.store.claimNextNormalInstruction();
					if (!instruction) {
						return;
					}
					if (this.taskCompiler) {
						await this.processTaskInstruction(instruction);
						continue;
					}
					let replyText = FAILURE_REPLY_TEXT;
					try {
						if (!this.agent) {
							throw new Error("User text agent is unavailable");
						}
						const result = await this.agent.run(instruction.text);
						if (result.trim()) {
							replyText = result;
						}
					} catch {
						replyText = FAILURE_REPLY_TEXT;
					}
					this.store.completeInstruction(instruction.instructionId, replyText, new Date().toISOString());
					this.scheduleDelivery();
				}
			})
			.catch(this.onBackgroundError)
			.finally(() => {
				this.agentDrainPromise = undefined;
				if (!this.closed && this.store.hasPendingNormalInstruction()) {
					this.scheduleAgentDrain();
				}
			});
	}

	private async processTaskInstruction(instruction: ExternalInstruction): Promise<void> {
		try {
			const parameters = await this.taskCompiler?.compile(instruction.text);
			if (!parameters) {
				throw new Error("Task compiler is unavailable");
			}
			if (parameters.kind === "follow_person") {
				const result = await this.mcp.callTool("follow_person", {
					query: "the person closest to the center of the image",
				});
				if (!result.includes("Starting to follow")) {
					throw new Error(`Official person follow did not start: ${result}`);
				}
				this.store.completeInstruction(
					instruction.instructionId,
					FOLLOW_ACCEPTED_REPLY_TEXT,
					new Date().toISOString(),
				);
				this.scheduleDelivery();
				return;
			}
			const now = new Date();
			const task = buildTaskSpec(instruction, parameters, now);
			const binding = this.store.createTaskBinding(instruction.instructionId, task, now.toISOString());
			await this.monitorTaskBinding(binding, true);
		} catch (error) {
			if (this.closed && this.taskAbortController.signal.aborted) {
				return;
			}
			const binding = this.store.getTaskBinding(instruction.instructionId);
			if (binding) {
				this.store.markTaskBindingFailed(binding.taskId, new Date().toISOString());
			}
			this.store.completeInstruction(instruction.instructionId, FAILURE_REPLY_TEXT, new Date().toISOString());
			if (error instanceof Error) {
				this.onBackgroundError(error);
			}
			this.scheduleDelivery();
		}
	}

	private async monitorTaskBinding(binding: StoredTaskBinding, submit: boolean): Promise<void> {
		try {
			if (submit) {
				try {
					await this.taskMonitor.submit(binding.task, this.taskAbortController.signal);
					this.store.markTaskSubmitted(binding.taskId, new Date().toISOString());
				} catch (startError) {
					// A transport failure can happen after the upstream accepted the
					// task. Never retry start_task; recover only by observing the
					// deterministic task ID.
					try {
						const terminal = await this.waitForTask(binding);
						this.completeTaskBinding(binding.instructionId, terminal);
						return;
					} catch {
						throw startError;
					}
				}
			}
			const terminal = await this.waitForTask(binding);
			this.completeTaskBinding(binding.instructionId, terminal);
		} catch (error) {
			if (this.closed && this.taskAbortController.signal.aborted) {
				return;
			}
			this.store.markTaskBindingFailed(binding.taskId, new Date().toISOString());
			this.store.completeInstruction(binding.instructionId, FAILURE_REPLY_TEXT, new Date().toISOString());
			if (error instanceof Error) {
				this.onBackgroundError(error);
			}
			this.scheduleDelivery();
		}
	}

	private waitForTask(binding: StoredTaskBinding) {
		return this.taskMonitor.waitForTerminal(
			binding.task,
			(snapshot) => {
				this.store.recordTaskSnapshot(binding.taskId, snapshot, new Date().toISOString());
			},
			this.taskAbortController.signal,
		);
	}

	private completeTaskBinding(
		instructionId: string,
		terminal: Awaited<ReturnType<TaskMonitor["waitForTerminal"]>>,
	): void {
		this.store.completeInstruction(instructionId, formatTerminalTaskReply(terminal), new Date().toISOString());
		this.scheduleDelivery();
	}

	private scheduleStopDrain(): void {
		if (this.closed || this.stopDrainPromise) {
			return;
		}
		this.stopDrainPromise = Promise.resolve()
			.then(async () => {
				while (!this.closed) {
					const instruction = this.store.claimNextStopInstruction();
					if (!instruction) {
						return;
					}
					let replyText = STOP_ACCEPTED_REPLY_TEXT;
					try {
						await this.mcp.callTool("stop_all", {});
					} catch {
						replyText = FAILURE_REPLY_TEXT;
					}
					this.store.completeInstruction(instruction.instructionId, replyText, new Date().toISOString());
					this.scheduleDelivery();
				}
			})
			.catch(this.onBackgroundError)
			.finally(() => {
				this.stopDrainPromise = undefined;
				if (!this.closed && this.store.hasPendingStopInstruction()) {
					this.scheduleStopDrain();
				}
			});
	}

	private scheduleDelivery(): void {
		if (this.closed || this.deliveryPromise) {
			return;
		}
		if (this.retryTimer) {
			clearTimeout(this.retryTimer);
			this.retryTimer = undefined;
		}
		this.deliveryPromise = Promise.resolve()
			.then(async () => {
				while (!this.closed) {
					const pending = this.store.nextDueReply(Date.now());
					if (!pending) {
						return;
					}
					try {
						await this.replyClient.deliver(pending.event);
						this.store.markReplyDelivered(pending.event.reply_id, new Date().toISOString());
					} catch {
						const retryDelay = Math.min(this.retryBaseMs * 2 ** pending.attempts, this.retryMaxMs);
						const retryAt = Date.now() + retryDelay;
						this.store.markReplyFailed(pending.event.reply_id, retryAt);
						return;
					}
				}
			})
			.catch(this.onBackgroundError)
			.finally(() => {
				this.deliveryPromise = undefined;
				this.scheduleNextDeliveryWakeup();
			});
	}

	private scheduleNextDeliveryWakeup(): void {
		if (this.closed || this.deliveryPromise || this.retryTimer) {
			return;
		}
		const nextAttemptAtMs = this.store.nextUndeliveredAttemptAtMs();
		if (nextAttemptAtMs === undefined) {
			return;
		}
		const delayMs = Math.max(0, nextAttemptAtMs - Date.now());
		if (delayMs === 0) {
			this.scheduleDelivery();
			return;
		}
		this.retryTimer = setTimeout(() => {
			this.retryTimer = undefined;
			this.scheduleDelivery();
		}, delayMs);
		this.retryTimer.unref();
	}

	async close(): Promise<void> {
		this.closed = true;
		this.taskAbortController.abort(new Error("Agent webhook service is closing"));
		if (this.retryTimer) {
			clearTimeout(this.retryTimer);
			this.retryTimer = undefined;
		}
		await Promise.all([this.agentDrainPromise, this.stopDrainPromise, this.deliveryPromise]);
		await this.agent?.close?.();
		await this.taskCompiler?.close?.();
		this.store.close();
	}
}

export function isStopPhrase(text: string): boolean {
	const normalized = text
		.normalize("NFKC")
		.trim()
		.replace(/[。.！!?？]+$/u, "")
		.trim()
		.toLowerCase();
	return normalized === "停" || normalized === "stop";
}
