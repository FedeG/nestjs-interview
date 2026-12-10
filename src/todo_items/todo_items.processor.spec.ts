import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Job, UnrecoverableError } from 'bullmq';
import { TodoItem } from './todo_item.entity';
import { TodoItemsProcessor } from './todo_items.processor';
import { COMPLETE_ALL_JOB } from './todo_items.queue';

interface QueryBuilderMock {
  update: jest.Mock;
  set: jest.Mock;
  where: jest.Mock;
  execute: jest.Mock;
}

describe('TodoItemsProcessor', () => {
  let processor: TodoItemsProcessor;
  let todoItemRepositoryMock: { createQueryBuilder: jest.Mock };
  let queryBuilderMock: QueryBuilderMock;

  // Jobs are plain objects in tests: only name and data are read by the worker.
  const buildJob = (name: string, data: unknown) =>
    ({ name, data }) as unknown as Job<{ todoListId: number }>;

  beforeEach(async () => {
    queryBuilderMock = {
      update: jest.fn(),
      set: jest.fn(),
      where: jest.fn(),
      execute: jest.fn(),
    };
    queryBuilderMock.update.mockReturnValue(queryBuilderMock);
    queryBuilderMock.set.mockReturnValue(queryBuilderMock);
    queryBuilderMock.where.mockReturnValue(queryBuilderMock);

    todoItemRepositoryMock = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilderMock),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TodoItemsProcessor,
        {
          provide: getRepositoryToken(TodoItem),
          useValue: todoItemRepositoryMock,
        },
      ],
    }).compile();

    processor = module.get(TodoItemsProcessor);
  });

  it('completes every item of the requested list and returns the affected count', async () => {
    queryBuilderMock.execute.mockResolvedValue({ affected: 3 });

    const result = await processor.process(
      buildJob(COMPLETE_ALL_JOB, { todoListId: 7 }),
    );

    expect(result).toEqual({ todoListId: 7, completedCount: 3 });
    expect(todoItemRepositoryMock.createQueryBuilder).toHaveBeenCalledTimes(1);
    expect(queryBuilderMock.update).toHaveBeenCalledWith(TodoItem);
    expect(queryBuilderMock.set).toHaveBeenCalledWith({ isCompleted: true });
    expect(queryBuilderMock.where).toHaveBeenCalledWith(
      '"listId" = :todoListId AND "isCompleted" = :isCompleted',
      { todoListId: 7, isCompleted: false },
    );
  });

  it('reports zero completed items when the bulk update affects nothing', async () => {
    queryBuilderMock.execute.mockResolvedValue({ affected: null });

    const result = await processor.process(
      buildJob(COMPLETE_ALL_JOB, { todoListId: 7 }),
    );

    expect(result).toEqual({ todoListId: 7, completedCount: 0 });
  });

  it('fails unrecoverably for an unsupported job name without querying items', async () => {
    await expect(
      processor.process(buildJob('delete-all', { todoListId: 7 })),
    ).rejects.toBeInstanceOf(UnrecoverableError);

    await expect(
      processor.process(buildJob('delete-all', { todoListId: 7 })),
    ).rejects.toThrow('Unsupported job: delete-all');

    expect(todoItemRepositoryMock.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('fails unrecoverably for a missing or non-numeric todoListId', async () => {
    await expect(
      processor.process(buildJob(COMPLETE_ALL_JOB, {})),
    ).rejects.toBeInstanceOf(UnrecoverableError);

    await expect(
      processor.process(buildJob(COMPLETE_ALL_JOB, { todoListId: '7' })),
    ).rejects.toBeInstanceOf(UnrecoverableError);

    expect(todoItemRepositoryMock.createQueryBuilder).not.toHaveBeenCalled();
  });
});
