import { Processor, WorkerHost } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Job, UnrecoverableError } from 'bullmq';
import { Repository } from 'typeorm';
import {
  CompleteAllJobPayload,
  CompleteAllJobResult,
} from '../interfaces/complete_all_job.interface';
import { TodoItem } from './todo_item.entity';
import { TODO_ITEMS_QUEUE, COMPLETE_ALL_JOB } from './todo_items.queue';

@Processor(TODO_ITEMS_QUEUE)
export class TodoItemsProcessor extends WorkerHost {
  constructor(
    @InjectRepository(TodoItem)
    private readonly todoItemRepository: Repository<TodoItem>,
  ) {
    super();
  }

  async process(
    job: Job<CompleteAllJobPayload>,
  ): Promise<CompleteAllJobResult> {
    if (job.name !== COMPLETE_ALL_JOB) {
      throw new UnrecoverableError(`Unsupported job: ${job.name}`);
    }

    const todoListId: unknown = job.data?.todoListId;

    if (typeof todoListId !== 'number') {
      throw new UnrecoverableError('Invalid complete-all payload');
    }

    const result = await this.todoItemRepository
      .createQueryBuilder()
      .update(TodoItem)
      .set({ isCompleted: true })
      .where('"listId" = :todoListId AND "isCompleted" = :isCompleted', {
        todoListId,
        isCompleted: false,
      })
      .execute();

    return { todoListId, completedCount: result.affected ?? 0 };
  }
}
