import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { TodoItem } from './todo_item.entity';
import { TodoList } from '../todo_lists/todo_list.entity';
import { TodoItemsController } from './todo_items.controller';
import { TodoItemsService } from './todo_items.service';
import { TODO_ITEMS_QUEUE } from './todo_items.queue';

@Module({
  imports: [
    TypeOrmModule.forFeature([TodoItem, TodoList]),
    BullModule.registerQueue({ name: TODO_ITEMS_QUEUE }),
  ],
  controllers: [TodoItemsController],
  providers: [TodoItemsService],
})
export class TodoItemsModule {}
