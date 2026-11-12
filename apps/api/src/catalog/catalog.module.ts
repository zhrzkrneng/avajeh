import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StorageService } from '../storage/storage.service';
import { CatalogService } from './catalog.service';
import { MediaProcessorService } from '../media/media-processor.service';
import { AdminBooksController, AdminCategoriesController, PublicCatalogController } from './catalog.controllers';

@Module({
  imports: [AuthModule],
  controllers: [PublicCatalogController, AdminBooksController, AdminCategoriesController],
  providers: [CatalogService, StorageService, MediaProcessorService],
  exports: [StorageService, MediaProcessorService],
})
export class CatalogModule {}
