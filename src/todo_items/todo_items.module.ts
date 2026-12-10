import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { TodoItem } from './todo_item.entity';
import { TodoList } from '../todo_lists/todo_list.entity';
import { TodoItemsController } from './todo_items.controller';
import { TodoItemsService } from './todo_items.service';
import { TodoItemsProcessor } from './todo_items.processor';
import { TODO_ITEMS_QUEUE } from './todo_items.queue';

@Module({
  imports: [
    TypeOrmModule.forFeature([TodoItem, TodoList]),
    BullModule.registerQueue({
      name: TODO_ITEMS_QUEUE,
      // Defaults live on the queue so the producer inherits retries and
      // bounded retention without passing options per job.
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: { age: 24 * 60 * 60, count: 1000 },
        removeOnFail: { age: 7 * 24 * 60 * 60, count: 1000 },
      },
    }),
  ],
  controllers: [TodoItemsController],
  providers: [TodoItemsService, TodoItemsProcessor],
})
export class TodoItemsModule {}
