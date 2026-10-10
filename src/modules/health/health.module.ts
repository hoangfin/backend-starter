import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller.js';
import healthConfig from './health.config.js';

@Module({
  imports: [TerminusModule.forRootAsync(healthConfig.asProvider())],
  controllers: [HealthController],
})
export class HealthModule {}
