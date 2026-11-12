import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StorageService } from '../storage/storage.service';
import { CatalogService } from './catalog.service';
import { AdminBooksController, AdminCategoriesController, PublicCatalogController } from './catalog.controllers';

@Module({
  imports: [AuthModule],
  controllers: [PublicCatalogController, AdminBooksController, AdminCategoriesController],
  providers: [CatalogService, StorageService],
  exports: [StorageService],
})
export class CatalogModule {}
