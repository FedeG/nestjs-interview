import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Server } from 'http';
import * as request from 'supertest';
import { TodoItemsController } from './todo_items.controller';
import { TodoItemsService } from './todo_items.service';
import { TodoItem } from './todo_item.entity';
import { TodoList } from '../todo_lists/todo_list.entity';
import {
  COMPLETE_ALL_JOB,
  PENDING_COMPLETE_ALL_STATES,
  TODO_ITEMS_QUEUE,
} from './todo_items.queue';

describe('TodoItemsController', () => {
  let app: INestApplication;
  let todoItemRepositoryMock: jest.Mocked<Record<string, jest.Mock>>;
  let todoListRepositoryMock: jest.Mocked<Record<string, jest.Mock>>;
  let todoItemsQueueMock: { add: jest.Mock; getJobs: jest.Mock };

  const itemsPath = (todoListId: number | string) =>
    `/api/todolists/${todoListId}/items`;
  const itemPath = (todoListId: number | string, itemId: number | string) =>
    `${itemsPath(todoListId)}/${itemId}`;
  const httpServer = () => app.getHttpServer() as Server;

  beforeEach(async () => {
    todoItemRepositoryMock = {
      find: jest.fn(),
      findOne: jest.fn(),
      findOneBy: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      delete: jest.fn(),
      update: jest.fn(),
    };
    todoListRepositoryMock = {
      find: jest.fn(),
      findOneBy: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      delete: jest.fn(),
    };
    todoItemsQueueMock = {
      add: jest.fn(),
      getJobs: jest.fn().mockResolvedValue([]),
    };
    todoItemRepositoryMock.count.mockResolvedValue(1);

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TodoItemsController],
      providers: [
        TodoItemsService,
        {
          provide: getRepositoryToken(TodoItem),
          useValue: todoItemRepositoryMock,
        },
        {
          provide: getRepositoryToken(TodoList),
          useValue: todoListRepositoryMock,
        },
        {
          provide: getQueueToken(TODO_ITEMS_QUEUE),
          useValue: todoItemsQueueMock,
        },
      ],
    }).compile();

    app = module.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/todolists/:todoListId/items', () => {
    it('returns only the list-scoped items in the documented shape', async () => {
      todoListRepositoryMock.findOneBy.mockResolvedValue({
        id: 7,
        name: 'Groceries',
      });
      todoItemRepositoryMock.find.mockResolvedValue([
        {
          id: 1,
          name: 'Milk',
          description: 'Buy milk',
          isCompleted: false,
          list: { id: 7, name: 'Groceries' },
        },
        {
          id: 2,
          name: 'Bread',
          description: 'Buy bread',
          isCompleted: true,
          list: { id: 7, name: 'Groceries' },
        },
      ]);

      const response = await request(httpServer())
        .get(itemsPath(7))
        .expect(200);

      expect(response.body).toEqual([
        {
          id: 1,
          name: 'Milk',
          description: 'Buy milk',
          isCompleted: false,
          listId: 7,
        },
        {
          id: 2,
          name: 'Bread',
          description: 'Buy bread',
          isCompleted: true,
          listId: 7,
        },
      ]);
      expect(todoItemRepositoryMock.find).toHaveBeenCalledWith({
        where: { list: { id: 7 } },
        relations: ['list'],
      });
    });

    it('returns 404 when the list does not exist and does not query items', async () => {
      todoListRepositoryMock.findOneBy.mockResolvedValue(null);

      await request(httpServer()).get(itemsPath(99)).expect(404);

      expect(todoItemRepositoryMock.find).not.toHaveBeenCalled();
    });

    it('returns 400 for a malformed todoListId without querying repositories', async () => {
      await request(httpServer()).get(itemsPath('abc')).expect(400);

      expect(todoListRepositoryMock.findOneBy).not.toHaveBeenCalled();
      expect(todoItemRepositoryMock.find).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/todolists/:todoListId/items', () => {
    it('creates an item and returns it with the owning listId', async () => {
      const list = { id: 7, name: 'Groceries' };
      const created = {
        name: 'Milk',
        description: 'Buy milk',
        isCompleted: true,
        list,
      };
      todoListRepositoryMock.findOneBy.mockResolvedValue(list);
      todoItemRepositoryMock.create.mockReturnValue(created);
      todoItemRepositoryMock.save.mockResolvedValue({ id: 1, ...created });

      const response = await request(httpServer())
        .post(itemsPath(7))
        .send({ name: 'Milk', description: 'Buy milk', isCompleted: true })
        .expect(201);

      expect(response.body).toEqual({
        id: 1,
        name: 'Milk',
        description: 'Buy milk',
        isCompleted: true,
        listId: 7,
      });
      expect(todoItemRepositoryMock.create).toHaveBeenCalledWith({
        name: 'Milk',
        description: 'Buy milk',
        isCompleted: true,
        list,
      });
    });

    it('defaults isCompleted to false when omitted', async () => {
      const list = { id: 7, name: 'Groceries' };
      const created = {
        name: 'Milk',
        description: 'Buy milk',
        isCompleted: false,
        list,
      };
      todoListRepositoryMock.findOneBy.mockResolvedValue(list);
      todoItemRepositoryMock.create.mockReturnValue(created);
      todoItemRepositoryMock.save.mockResolvedValue({ id: 1, ...created });

      const response = await request(httpServer())
        .post(itemsPath(7))
        .send({ name: 'Milk', description: 'Buy milk' })
        .expect(201);

      expect(response.body).toMatchObject({ isCompleted: false });
      expect(todoItemRepositoryMock.create).toHaveBeenCalledWith({
        name: 'Milk',
        description: 'Buy milk',
        isCompleted: false,
        list,
      });
    });

    it('returns 404 and does not save when the list does not exist', async () => {
      todoListRepositoryMock.findOneBy.mockResolvedValue(null);

      await request(httpServer())
        .post(itemsPath(99))
        .send({ name: 'Milk', description: 'Buy milk' })
        .expect(404);

      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('returns 400 and does not save when name is missing', async () => {
      await request(httpServer())
        .post(itemsPath(7))
        .send({ description: 'Buy milk' })
        .expect(400);

      expect(todoListRepositoryMock.findOneBy).not.toHaveBeenCalled();
      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('returns 400 and does not save when description is missing', async () => {
      await request(httpServer())
        .post(itemsPath(7))
        .send({ name: 'Milk' })
        .expect(400);

      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('returns 400 and does not save when a field has the wrong type', async () => {
      await request(httpServer())
        .post(itemsPath(7))
        .send({ name: 123, description: 'Buy milk' })
        .expect(400);

      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('returns 400 for a malformed todoListId and does not save', async () => {
      await request(httpServer())
        .post(itemsPath('abc'))
        .send({ name: 'Milk', description: 'Buy milk' })
        .expect(400);

      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/todolists/:todoListId/items/complete-all', () => {
    it('enqueues the job and returns 202 with the queued job identity', async () => {
      todoListRepositoryMock.findOneBy.mockResolvedValue({
        id: 7,
        name: 'Groceries',
      });
      todoItemsQueueMock.add.mockResolvedValue({ id: '42' });

      const response = await request(httpServer())
        .post(`${itemsPath(7)}/complete-all`)
        .expect(202);

      expect(response.body).toEqual({
        jobId: '42',
        todoListId: 7,
        status: 'queued',
      });
      expect(todoItemsQueueMock.getJobs).toHaveBeenCalledWith(
        PENDING_COMPLETE_ALL_STATES,
      );
      expect(todoItemRepositoryMock.count).toHaveBeenCalledWith({
        where: { list: { id: 7 }, isCompleted: false },
      });
      expect(todoItemsQueueMock.add).toHaveBeenCalledTimes(1);
      expect(todoItemsQueueMock.add).toHaveBeenCalledWith(COMPLETE_ALL_JOB, {
        todoListId: 7,
      });
      expect(todoItemRepositoryMock.update).not.toHaveBeenCalled();
      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('returns 409 and does not enqueue when a complete-all job is already pending', async () => {
      todoListRepositoryMock.findOneBy.mockResolvedValue({
        id: 7,
        name: 'Groceries',
      });
      todoItemsQueueMock.getJobs.mockResolvedValue([
        { name: COMPLETE_ALL_JOB, data: { todoListId: 7 } },
      ]);

      const response = await request(httpServer())
        .post(`${itemsPath(7)}/complete-all`)
        .expect(409);

      expect(response.body).toEqual({
        message: 'A complete-all job for todo list 7 is already pending',
        error: 'Conflict',
        statusCode: 409,
      });
      expect(todoItemsQueueMock.add).not.toHaveBeenCalled();
    });

    it('returns 409 and does not enqueue when the list has no incomplete items', async () => {
      todoListRepositoryMock.findOneBy.mockResolvedValue({
        id: 7,
        name: 'Groceries',
      });
      todoItemRepositoryMock.count.mockResolvedValue(0);

      const response = await request(httpServer())
        .post(`${itemsPath(7)}/complete-all`)
        .expect(409);

      expect(response.body).toEqual({
        message: 'Todo list 7 has no incomplete items to complete',
        error: 'Conflict',
        statusCode: 409,
      });
      expect(todoItemsQueueMock.add).not.toHaveBeenCalled();
    });

    it('returns 404 and does not enqueue when the list does not exist', async () => {
      todoListRepositoryMock.findOneBy.mockResolvedValue(null);

      await request(httpServer())
        .post(`${itemsPath(99)}/complete-all`)
        .expect(404);

      expect(todoItemsQueueMock.add).not.toHaveBeenCalled();
    });

    it('returns 400 for a malformed todoListId and does not enqueue', async () => {
      await request(httpServer())
        .post(`${itemsPath('abc')}/complete-all`)
        .expect(400);

      expect(todoListRepositoryMock.findOneBy).not.toHaveBeenCalled();
      expect(todoItemsQueueMock.add).not.toHaveBeenCalled();
    });

    it('returns 503 without leaking queue internals when enqueueing fails', async () => {
      todoListRepositoryMock.findOneBy.mockResolvedValue({
        id: 7,
        name: 'Groceries',
      });
      todoItemsQueueMock.add.mockRejectedValue(
        new Error('connect ECONNREFUSED 127.0.0.1:6379'),
      );

      const response = await request(httpServer())
        .post(`${itemsPath(7)}/complete-all`)
        .expect(503);

      expect(response.body).toEqual({
        message: 'Complete-all queue is unavailable',
        error: 'Service Unavailable',
        statusCode: 503,
      });
      expect(todoItemRepositoryMock.update).not.toHaveBeenCalled();
      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('returns 503 when the enqueued job has no id', async () => {
      todoListRepositoryMock.findOneBy.mockResolvedValue({
        id: 7,
        name: 'Groceries',
      });
      todoItemsQueueMock.add.mockResolvedValue({ id: undefined });

      const response = await request(httpServer())
        .post(`${itemsPath(7)}/complete-all`)
        .expect(503);

      expect(response.body).toEqual({
        message: 'Complete-all queue is unavailable',
        error: 'Service Unavailable',
        statusCode: 503,
      });
    });
  });

  describe('GET /api/todolists/:todoListId/items/:itemId', () => {
    it('returns the item scoped to both ids in the documented shape', async () => {
      todoItemRepositoryMock.findOne.mockResolvedValue({
        id: 3,
        name: 'Milk',
        description: 'Buy milk',
        isCompleted: true,
        list: { id: 7, name: 'Groceries' },
      });

      const response = await request(httpServer())
        .get(itemPath(7, 3))
        .expect(200);

      expect(response.body).toEqual({
        id: 3,
        name: 'Milk',
        description: 'Buy milk',
        isCompleted: true,
        listId: 7,
      });
      expect(todoItemRepositoryMock.findOne).toHaveBeenCalledWith({
        where: { id: 3, list: { id: 7 } },
        relations: ['list'],
      });
    });

    it('returns 404 when the item does not exist in the list', async () => {
      todoItemRepositoryMock.findOne.mockResolvedValue(null);

      await request(httpServer()).get(itemPath(7, 404)).expect(404);
    });

    it('returns 404 for an item that belongs to a different list', async () => {
      todoItemRepositoryMock.findOne.mockResolvedValue(null);

      await request(httpServer()).get(itemPath(7, 3)).expect(404);

      expect(todoItemRepositoryMock.findOne).toHaveBeenCalledWith({
        where: { id: 3, list: { id: 7 } },
        relations: ['list'],
      });
    });

    it('returns 400 for a malformed itemId without querying items', async () => {
      await request(httpServer()).get(itemPath(7, 'abc')).expect(400);

      expect(todoItemRepositoryMock.findOne).not.toHaveBeenCalled();
    });

    it('returns 400 for a malformed todoListId without querying items', async () => {
      await request(httpServer()).get(itemPath('abc', 3)).expect(400);

      expect(todoItemRepositoryMock.findOne).not.toHaveBeenCalled();
    });
  });

  describe('PUT /api/todolists/:todoListId/items/:itemId', () => {
    const existingItem = () => ({
      id: 3,
      name: 'Milk',
      description: 'Buy milk',
      isCompleted: false,
      list: { id: 7, name: 'Groceries' },
    });

    it('replaces all mutable fields, preserves id and list, and saves once', async () => {
      todoItemRepositoryMock.findOne.mockResolvedValue(existingItem());
      todoItemRepositoryMock.save.mockResolvedValue({
        id: 3,
        name: 'Milk and bread',
        description: 'Buy both at the store',
        isCompleted: true,
        list: { id: 7, name: 'Groceries' },
      });

      const response = await request(httpServer())
        .put(itemPath(7, 3))
        .send({
          name: 'Milk and bread',
          description: 'Buy both at the store',
          isCompleted: true,
        })
        .expect(200);

      expect(response.body).toEqual({
        id: 3,
        name: 'Milk and bread',
        description: 'Buy both at the store',
        isCompleted: true,
        listId: 7,
      });
      expect(todoItemRepositoryMock.findOne).toHaveBeenCalledWith({
        where: { id: 3, list: { id: 7 } },
        relations: ['list'],
      });
      expect(todoItemRepositoryMock.save).toHaveBeenCalledTimes(1);
      expect(todoItemRepositoryMock.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 3,
          name: 'Milk and bread',
          description: 'Buy both at the store',
          isCompleted: true,
          list: { id: 7, name: 'Groceries' },
        }),
      );
    });

    it('returns 404 and does not save when the item does not exist in the list', async () => {
      todoItemRepositoryMock.findOne.mockResolvedValue(null);

      await request(httpServer())
        .put(itemPath(7, 404))
        .send({
          name: 'Milk',
          description: 'Buy milk',
          isCompleted: false,
        })
        .expect(404);

      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('returns 404 and does not save for an item belonging to a different list', async () => {
      todoItemRepositoryMock.findOne.mockResolvedValue(null);

      await request(httpServer())
        .put(itemPath(7, 3))
        .send({
          name: 'Milk',
          description: 'Buy milk',
          isCompleted: false,
        })
        .expect(404);

      expect(todoItemRepositoryMock.findOne).toHaveBeenCalledWith({
        where: { id: 3, list: { id: 7 } },
        relations: ['list'],
      });
      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('returns 400 and does not save when isCompleted is missing', async () => {
      await request(httpServer())
        .put(itemPath(7, 3))
        .send({ name: 'Milk', description: 'Buy milk' })
        .expect(400);

      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('returns 400 and does not save when name is missing', async () => {
      await request(httpServer())
        .put(itemPath(7, 3))
        .send({ description: 'Buy milk', isCompleted: false })
        .expect(400);

      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('returns 400 and does not save when a field has the wrong type', async () => {
      await request(httpServer())
        .put(itemPath(7, 3))
        .send({
          name: 'Milk',
          description: 'Buy milk',
          isCompleted: 'yes',
        })
        .expect(400);

      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('returns 400 and does not save for a malformed itemId', async () => {
      await request(httpServer())
        .put(itemPath(7, 'abc'))
        .send({
          name: 'Milk',
          description: 'Buy milk',
          isCompleted: false,
        })
        .expect(400);

      expect(todoItemRepositoryMock.save).not.toHaveBeenCalled();
    });
  });

  describe('DELETE /api/todolists/:todoListId/items/:itemId', () => {
    it('deletes the item scoped to both ids and returns an empty 200 response', async () => {
      todoItemRepositoryMock.findOne.mockResolvedValue({
        id: 3,
        name: 'Milk',
        description: 'Buy milk',
        isCompleted: false,
        list: { id: 7, name: 'Groceries' },
      });

      const response = await request(httpServer())
        .delete(itemPath(7, 3))
        .expect(200);

      expect(response.text).toBe('');
      expect(todoItemRepositoryMock.findOne).toHaveBeenCalledWith({
        where: { id: 3, list: { id: 7 } },
        relations: ['list'],
      });
      expect(todoItemRepositoryMock.delete).toHaveBeenCalledWith(3);
    });

    it('returns 404 and does not delete when the item does not exist in the list', async () => {
      todoItemRepositoryMock.findOne.mockResolvedValue(null);

      await request(httpServer()).delete(itemPath(7, 404)).expect(404);

      expect(todoItemRepositoryMock.delete).not.toHaveBeenCalled();
    });

    it('returns 404 and does not delete for an item belonging to a different list', async () => {
      todoItemRepositoryMock.findOne.mockResolvedValue(null);

      await request(httpServer()).delete(itemPath(7, 3)).expect(404);

      expect(todoItemRepositoryMock.findOne).toHaveBeenCalledWith({
        where: { id: 3, list: { id: 7 } },
        relations: ['list'],
      });
      expect(todoItemRepositoryMock.delete).not.toHaveBeenCalled();
    });

    it('returns 400 for a malformed itemId without deleting', async () => {
      await request(httpServer()).delete(itemPath(7, 'abc')).expect(400);

      expect(todoItemRepositoryMock.delete).not.toHaveBeenCalled();
    });
  });
});
