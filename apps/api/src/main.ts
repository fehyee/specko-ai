import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';

loadEnv({ path: resolve(__dirname, '../.env') });

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1');
  app.use((req: Request, res: Response, next: NextFunction) => {
    const started = Date.now();
    res.on('finish', () => {
      const path = req.originalUrl ?? req.url;
      if (!path.startsWith('/api/v1/auth') && !path.startsWith('/api/v1/health')) return;
      console.log(
        `[http] ${req.method} ${path} → ${res.statusCode} (${Date.now() - started}ms)`,
      );
    });
    next();
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableCors({
    origin: (() => {
      const configured = process.env.CORS_ORIGIN?.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
      if (!configured?.length) {
        return ['http://localhost:3000', 'http://localhost:3001'];
      }
      return (
        origin: string | undefined,
        callback: (err: Error | null, allow?: boolean) => void,
      ) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (configured.includes(origin)) {
          callback(null, true);
          return;
        }
        try {
          const { hostname } = new URL(origin);
          if (
            hostname === 'specko.ai' ||
            hostname === 'www.specko.ai' ||
            hostname === 'admin.specko.ai' ||
            hostname === 'learn.specko.ai' ||
            hostname === 'sic-ai-web.vercel.app' ||
            hostname.endsWith('.vercel.app')
          ) {
            callback(null, true);
            return;
          }
        } catch {
          /* ignore invalid origin */
        }
        callback(null, false);
      };
    })(),
    credentials: true,
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Specko AI API')
    .setDescription(
      'Specko AI API — onchain intelligence and automated execution. Frontend never talks to third-party providers — all intelligence and trade flows through this backend.',
    )
    .setVersion('0.1.0')
    .addBearerAuth()
    .addTag('health', 'Service health')
    .addTag('auth', 'Authentication')
    .addTag('users', 'User profile')
    .addTag('classify', 'Target classification (Auto detect)')
    .addTag('resolve', 'Search resolver (name → entity)')
    .addTag('investigations', 'Investigation workflows')
    .addTag('convictions', 'Conviction Call-out — wallet-private buy attestations')
    .addTag('telegram', 'Specko Telegram bot — in-app Conviction call-outs')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document, {
    useGlobalPrefix: false,
    swaggerOptions: {
      persistAuthorization: true,
    },
  });

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);

  console.log(`Specko AI API  → http://localhost:${port}/api/v1`);
  console.log(`Swagger UI  → http://localhost:${port}/docs`);
}

void bootstrap();
