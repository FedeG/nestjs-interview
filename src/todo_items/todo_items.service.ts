import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { Repository } from 'typeorm';
import { CreateTodoItemDto } from './dtos/create-todo_item';
import { ReplaceTodoItemDto } from './dtos/replace-todo_item';
import {
  CompleteAllJobPayload,
  CompleteAllJobResponse,
} from '../interfaces/complete_all_job.interface';
import { TodoItem as TodoItemResponse } from '../interfaces/todo_item.interface';
import { TodoItem } from './todo_item.entity';
import { TodoList } from '../todo_lists/todo_list.entity';
import {
  COMPLETE_ALL_JOB,
  PENDING_COMPLETE_ALL_STATES,
  TODO_ITEMS_QUEUE,
} from './todo_items.queue';

@Injectable()
export class TodoItemsService {
  constructor(
    @InjectRepository(TodoItem)
    private readonly todoItemRepository: Repository<TodoItem>,
    @InjectRepository(TodoList)
    private readonly todoListRepository: Repository<TodoList>,
    @InjectQueue(TODO_ITEMS_QUEUE)
    private readonly todoItemsQueue: Queue,
  ) {}

  async all(todoListId: number): Promise<TodoItemResponse[]> {
    await this.getListOrFail(todoListId);

    const items = await this.todoItemRepository.find({
      where: { list: { id: todoListId } },
      relations: ['list'],
    });

    return items.map((item) => this.toResponse(item));
  }

  async create(
    todoListId: number,
    dto: CreateTodoItemDto,
  ): Promise<TodoItemResponse> {
    this.validate(dto);

    const list = await this.getListOrFail(todoListId);
    const item = this.todoItemRepository.create({
      name: dto.name,
      description: dto.description,
      isCompleted: dto.isCompleted ?? false,
      list,
    });

    const saved = await this.todoItemRepository.save(item);

    return this.toResponse(saved);
  }

  async show(todoListId: number, itemId: number): Promise<TodoItemResponse> {
    const item = await this.getItemOrFail(todoListId, itemId);

    return this.toResponse(item);
  }

  async replace(
    todoListId: number,
    itemId: number,
    dto: ReplaceTodoItemDto,
  ): Promise<TodoItemResponse> {
    this.validateReplace(dto);

    const item = await this.getItemOrFail(todoListId, itemId);

    item.name = dto.name;
    item.description = dto.description;
    item.isCompleted = dto.isCompleted;

    const saved = await this.todoItemRepository.save(item);

    return this.toResponse(saved);
  }

  async delete(todoListId: number, itemId: number): Promise<void> {
    const item = await this.getItemOrFail(todoListId, itemId);

    await this.todoItemRepository.delete(item.id);
  }

  async enqueueCompleteAll(
    todoListId: number,
  ): Promise<CompleteAllJobResponse> {
    // Verify the list before touching Redis so an unknown list stays a 404
    // instead of surfacing as a queue failure.
    await this.getListOrFail(todoListId);

    let pendingJobs: Job[];
    let incompleteCount: number;

    try {
      pendingJobs = await this.todoItemsQueue.getJobs(
        PENDING_COMPLETE_ALL_STATES,
      );
      incompleteCount = await this.todoItemRepository.count({
        where: { list: { id: todoListId }, isCompleted: false },
      });
    } catch {
      throw new ServiceUnavailableException(
        'Complete-all queue is unavailable',
      );
    }

    const hasPendingJob = pendingJobs.some(
      (pending) =>
        pending.name === COMPLETE_ALL_JOB &&
        (pending.data as CompleteAllJobPayload).todoListId === todoListId,
    );

    if (hasPendingJob) {
      throw new ConflictException(
        `A complete-all job for todo list ${todoListId} is already pending`,
      );
    }

    if (incompleteCount === 0) {
      throw new ConflictException(
        `Todo list ${todoListId} has no incomplete items to complete`,
      );
    }

    let job: Job;

    try {
      job = await this.todoItemsQueue.add(COMPLETE_ALL_JOB, {
        todoListId,
      });
    } catch {
      // Never leak Redis internals: the client only needs to know the queue
      // could not accept the job, so it can retry later.
      throw new ServiceUnavailableException(
        'Complete-all queue is unavailable',
      );
    }

    if (job.id === undefined) {
      throw new ServiceUnavailableException(
        'Complete-all queue is unavailable',
      );
    }

    return { jobId: String(job.id), todoListId, status: 'queued' };
  }

  private async getItemOrFail(
    todoListId: number,
    itemId: number,
  ): Promise<TodoItem> {
    // Scoping the lookup by both ids keeps cross-list items invisible: an item
    // that belongs to another list is indistinguishable from a missing one.
    const item = await this.todoItemRepository.findOne({
      where: { id: itemId, list: { id: todoListId } },
      relations: ['list'],
    });

    if (!item) {
      throw new NotFoundException(
        `Todo item ${itemId} not found in todo list ${todoListId}`,
      );
    }

    return item;
  }

  private async getListOrFail(todoListId: number): Promise<TodoList> {
    const list = await this.todoListRepository.findOneBy({ id: todoListId });

    if (!list) {
      throw new NotFoundException(`Todo list ${todoListId} not found`);
    }

    return list;
  }

  private validate(dto: CreateTodoItemDto): void {
    if (typeof dto?.name !== 'string') {
      throw new BadRequestException('name is required and must be a string');
    }

    if (typeof dto?.description !== 'string') {
      throw new BadRequestException(
        'description is required and must be a string',
      );
    }

    if (dto.isCompleted !== undefined && typeof dto.isCompleted !== 'boolean') {
      throw new BadRequestException('isCompleted must be a boolean');
    }
  }

  private validateReplace(dto: ReplaceTodoItemDto): void {
    this.validate(dto);

    if (typeof dto.isCompleted !== 'boolean') {
      throw new BadRequestException(
        'isCompleted is required and must be a boolean',
      );
    }
  }

  private toResponse(item: TodoItem): TodoItemResponse {
    return {
      id: item.id,
      name: item.name,
      description: item.description,
      isCompleted: item.isCompleted,
      listId: item.list.id,
    };
  }
}
