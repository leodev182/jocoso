import { NestFactory, HttpAdapterHost } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import helmet from 'helmet';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { initSentry } from './infrastructure/monitoring/sentry';
import { SentryExceptionFilter } from './infrastructure/monitoring/sentry-exception.filter';

initSentry();

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    cors: {
      origin: (process.env.ALLOWED_ORIGINS ?? 'http://localhost:3000').split(','),
      credentials: true,
      methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    },
  });
  const config = app.get(ConfigService);

  // Detrás de un solo proxy (nginx): req.ip pasa a ser la IP real del visitante.
  // Sin esto el throttler veía a todos con la IP de nginx y los límites eran compartidos.
  app.set('trust proxy', 1);

  app.use(helmet());

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useLogger(app.get(Logger));
  // BaseExceptionFilter necesita el httpAdapter; sin él no envía respuesta y los errores quedan colgados
  app.useGlobalFilters(new SentryExceptionFilter(app.get(HttpAdapterHost).httpAdapter));

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Jocoso API')
    .setDescription('API del storefront, operaciones e integraciones de Jocoso')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, swaggerDocument, {
    jsonDocumentUrl: 'api/docs-json',
  });

  const port = config.get<number>('PORT', 3000);
  await app.listen(port);
  app.get(Logger).log(`App running on port ${port}`, 'Bootstrap');
}
bootstrap();
