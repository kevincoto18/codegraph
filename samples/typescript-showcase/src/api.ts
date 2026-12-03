/** HTTP-like routes registered with callbacks and object-literal handlers. */
import { type Application, createApp } from './app';
import type { OrderService } from './services/orderService';

type Handler = (body: Record<string, unknown>) => unknown;

export class Router {
  readonly routes = new Map<string, Handler>();

  route(method: string, path: string, handler: Handler): this {
    this.routes.set(`${method} ${path}`, handler);
    return this;
  }

  get(path: string, handler: Handler): this {
    return this.route('GET', path, handler);
  }

  post(path: string, handler: Handler): this {
    return this.route('POST', path, handler);
  }
}

let app: Application | undefined;

export function getApp(): Application {
  app ??= createApp();
  return app;
}

export function getService(): OrderService {
  return getApp().service;
}

export const handlers = {
  createOrder(body: Record<string, unknown>): unknown {
    const service = getService();
    const order = service.placeOrder(String(body.customer), []);
    return { summary: order.summary(), pending: service.pendingCount };
  },
  report: (): unknown => getApp().report(),
};

export const router = new Router()
  .post('/orders', handlers.createOrder)
  .get('/orders/report', handlers.report);
