import { Injectable, Logger, ServiceUnavailableException, BadRequestException } from '@nestjs/common';
import { MlAuthService } from './ml-auth.service';

export interface MlItem {
  id?: string;
  title: string;
  category_id: string;
  price: number;
  currency_id: string;
  available_quantity: number;
  buying_mode: string;
  condition: string;
  listing_type_id: string;
  variations?: MlVariation[];
  attributes?: MlAttribute[];
}

export interface MlVariation {
  id?: number;
  price: number;
  available_quantity: number;
  attribute_combinations: MlAttribute[];
}

export interface MlAttribute {
  id: string;
  value_name: string;
}

export interface MlVariationDetail {
  id: number;
  price: number;
  available_quantity: number;
  picture_ids: string[];
  attribute_combinations: { id: string; name: string; value_name: string }[];
}

export interface MlItemDetail {
  id: string;
  title: string;
  price: number;
  available_quantity: number;
  thumbnail: string;
  pictures: { id: string; secure_url: string }[];
  variations: MlVariationDetail[];
  seller_id?: number;
  status?: string;
}

export interface MlCatalogProduct {
  id: string;
  name: string;
  pictures: { id: string; url: string }[];
}

@Injectable()
export class MlClient {
  private readonly logger = new Logger(MlClient.name);
  private readonly baseUrl = 'https://api.mercadolibre.com';

  constructor(private readonly auth: MlAuthService) {}

  async get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }

  async post<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>('POST', path, body);
  }

  async put<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>('PUT', path, body);
  }

  async getUserInfo(): Promise<{ id: number; nickname: string; email: string }> {
    return this.get('/users/me');
  }

  async createItem(item: MlItem): Promise<{ id: string; permalink: string }> {
    return this.post('/items', item);
  }

  async updateItemStock(mlItemId: string, mlVariationId: string | null, quantity: number): Promise<void> {
    if (mlVariationId) {
      await this.put(`/items/${mlItemId}/variations/${mlVariationId}`, { available_quantity: quantity });
    } else {
      await this.put(`/items/${mlItemId}`, { available_quantity: quantity });
    }
  }

  async getItem(mlItemId: string): Promise<{ pictures: { secure_url: string }[] }> {
    return this.get(`/items/${mlItemId}`);
  }

  async getOrder(mlOrderId: string): Promise<any> {
    return this.get(`/orders/${mlOrderId}`);
  }

  async searchPaidOrders(sellerId: string, since: Date): Promise<{ id: number }[]> {
    const from = since.toISOString();
    const results: { id: number }[] = [];
    let offset = 0;
    const limit = 50;

    while (true) {
      const res = await this.get<{ results: { id: number }[]; paging: { total: number } }>(
        `/orders/search?seller=${sellerId}&order.status=paid&order.date_created.from=${from}&limit=${limit}&offset=${offset}`,
      );
      results.push(...res.results);
      if (results.length >= res.paging.total) break;
      offset += limit;
    }

    return results;
  }

  async getItemDetail(mlItemId: string): Promise<MlItemDetail> {
    return this.get<MlItemDetail>(`/items/${mlItemId}`);
  }

  // Busca publicaciones propias por nombre, SKU o ID (MLC...). Incluye pausadas e
  // ítems de catálogo propios; excluye las cerradas.
  async searchSellerItems(query: string, limit = 10): Promise<MlItemDetail[]> {
    const sellerId = await this.auth.getStoredSellerId();
    if (!sellerId) throw new ServiceUnavailableException('ML no conectado. Autoriza la cuenta primero desde el módulo MercadoLibre.');
    const q = query.trim();
    if (!q) return [];

    if (/^MLC\d+$/i.test(q)) {
      const item = await this.get<MlItemDetail>(`/items/${q.toUpperCase()}`).catch(() => null);
      return item && String(item.seller_id) === String(sellerId) ? [item] : [];
    }

    const base = `/users/${sellerId}/items/search?limit=${limit}`;
    const [byTitle, bySku] = await Promise.all([
      this.get<{ results: string[] }>(`${base}&q=${encodeURIComponent(q)}`),
      this.get<{ results: string[] }>(`${base}&seller_sku=${encodeURIComponent(q)}`).catch(() => ({ results: [] as string[] })),
    ]);
    const ids = [...new Set([...(bySku.results ?? []), ...(byTitle.results ?? [])])].slice(0, 20);
    if (!ids.length) return [];

    const rows = await this.get<{ code: number; body: MlItemDetail }[]>(`/items?ids=${ids.join(',')}`);
    return rows
      .filter(r => r.code === 200 && r.body.status !== 'closed')
      .map(r => r.body);
  }

  // Busca en el catálogo de ML (productos de catálogo, no publicaciones).
  // Sirve para obtener imágenes cuando no hay publicación propia que vincular.
  async searchCatalogProducts(query: string, limit = 10): Promise<MlCatalogProduct[]> {
    const q = query.trim();
    if (!q) return [];

    if (/^MLC\d+$/i.test(q)) {
      const product = await this.get<MlCatalogProduct>(`/products/${q.toUpperCase()}`).catch(() => null);
      return product ? [product] : [];
    }

    const { results } = await this.get<{ results: MlCatalogProduct[] }>(
      `/products/search?status=active&site_id=MLC&q=${encodeURIComponent(q)}&limit=${limit}`,
    );
    return (results ?? [])
      .map(p => ({ id: p.id, name: p.name, pictures: (p.pictures ?? []).filter(pic => pic.url) }))
      .filter(p => p.pictures.length);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const sellerId = await this.auth.getStoredSellerId();
    if (!sellerId) throw new ServiceUnavailableException('ML no conectado. Autoriza la cuenta primero desde el módulo MercadoLibre.');

    const token = await this.auth.getValidToken(sellerId);

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) {
      const err = await res.text();
      this.logger.error(`ML API ${method} ${path} → ${res.status}: ${err}`);
      throw new BadRequestException(`Error de ML (${res.status}): ${err}`);
    }

    return res.json() as Promise<T>;
  }
}
