import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { CommerceModule } from '../commerce/commerce.module';
import { StreamController } from './stream.controllers';

@Module({ imports: [AuthModule, CatalogModule, CommerceModule], controllers: [StreamController] })
export class MediaModule {}
