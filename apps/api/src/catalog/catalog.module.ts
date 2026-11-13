import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StorageService } from '../storage/storage.service';
import { CatalogService } from './catalog.service';
import { MediaProcessorService } from '../media/media-processor.service';
import { ObjectStoreService } from '../storage/object-store.service';
import { AdminBooksController, AdminCategoriesController, PublicCatalogController } from './catalog.controllers';
import { AdminPeopleController } from './people.controller';
import { HomeBlocksController } from './home-blocks.controller';

@Module({
  imports: [AuthModule],
  controllers: [PublicCatalogController, AdminBooksController, AdminCategoriesController, AdminPeopleController, HomeBlocksController],
  providers: [CatalogService, StorageService, MediaProcessorService, ObjectStoreService],
  exports: [StorageService, MediaProcessorService, ObjectStoreService],
})
export class CatalogModule {}
