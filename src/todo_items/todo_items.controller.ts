import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
} from '@nestjs/common';
import { CreateTodoItemDto } from './dtos/create-todo_item';
import { ReplaceTodoItemDto } from './dtos/replace-todo_item';
import { CompleteAllJobResponse } from '../interfaces/complete_all_job.interface';
import { TodoItem } from '../interfaces/todo_item.interface';
import { TodoItemsService } from './todo_items.service';

@Controller('api/todolists/:todoListId/items')
export class TodoItemsController {
  constructor(private readonly todoItemsService: TodoItemsService) {}

  @Get()
  index(
    @Param('todoListId', ParseIntPipe) todoListId: number,
  ): Promise<TodoItem[]> {
    return this.todoItemsService.all(todoListId);
  }

  @Get('/:itemId')
  show(
    @Param('todoListId', ParseIntPipe) todoListId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
  ): Promise<TodoItem> {
    return this.todoItemsService.show(todoListId, itemId);
  }

  @Post()
  create(
    @Param('todoListId', ParseIntPipe) todoListId: number,
    @Body() dto: CreateTodoItemDto,
  ): Promise<TodoItem> {
    return this.todoItemsService.create(todoListId, dto);
  }

  @Post('/complete-all')
  @HttpCode(202)
  completeAll(
    @Param('todoListId', ParseIntPipe) todoListId: number,
  ): Promise<CompleteAllJobResponse> {
    return this.todoItemsService.enqueueCompleteAll(todoListId);
  }

  @Put('/:itemId')
  replace(
    @Param('todoListId', ParseIntPipe) todoListId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: ReplaceTodoItemDto,
  ): Promise<TodoItem> {
    return this.todoItemsService.replace(todoListId, itemId, dto);
  }

  @Delete('/:itemId')
  delete(
    @Param('todoListId', ParseIntPipe) todoListId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
  ): Promise<void> {
    return this.todoItemsService.delete(todoListId, itemId);
  }
}
