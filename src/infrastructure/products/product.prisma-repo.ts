import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { IProductRepository, StorefrontProductFilters } from '../../domain/products/repositories/product.repository';
import { Product, ProductStatus, ProductProps } from '../../domain/products/entities/product.entity';

@Injectable()
export class ProductPrismaRepository implements IProductRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<Product | null> {
    const row = await this.prisma.product.findUnique({ where: { id, deletedAt: null } });
    return row ? this.toEntity(row) : null;
  }

  async findAll(status?: string, page = 1, limit = 20, search?: string): Promise<{ products: Product[]; total: number }> {
    const where: any = { deletedAt: null };
    if (status) where.status = status;
    if (search) where.title = { contains: search, mode: 'insensitive' };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);
    return { products: rows.map((r) => this.toEntity(r)), total };
  }

  async findPublic({ featured, tagSlug, search, page = 1, limit = 12 }: StorefrontProductFilters): Promise<{ products: Product[]; total: number }> {
    const where: any = { status: 'ACTIVE', deletedAt: null };
    if (featured !== undefined) where.featured = featured;
    if (search) where.title = { contains: search, mode: 'insensitive' };
    if (tagSlug) where.tags = { some: { tag: { slug: tagSlug, isActive: true } } };
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);
    return { products: rows.map((r) => this.toEntity(r)), total };
  }

  async findPublicBySlugOrId(slugOrId: string): Promise<Product | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);
    const row = await this.prisma.product.findFirst({
      where: {
        status: 'ACTIVE',
        deletedAt: null,
        OR: isUuid ? [{ slug: slugOrId }, { id: slugOrId }] : [{ slug: slugOrId }],
      },
    });
    return row ? this.toEntity(row) : null;
  }

  async save(product: Product): Promise<void> {
    const d = product.toPersistence();
    await this.prisma.product.create({
      data: { id: d.id, title: d.title, slug: d.slug, description: d.description, brand: d.brand, status: d.status as any, featured: d.featured, mlItemId: d.mlItemId, images: d.images },
    });
  }

  async update(product: Product): Promise<void> {
    const d = product.toPersistence();
    await this.prisma.product.update({
      where: { id: d.id },
      data: { title: d.title, slug: d.slug, description: d.description, brand: d.brand, status: d.status as any, featured: d.featured, mlItemId: d.mlItemId, images: d.images },
    });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.product.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  private toEntity(row: any): Product {
    return Product.reconstitute({
      id: row.id, title: row.title, slug: row.slug ?? null,
      description: row.description, brand: row.brand ?? null,
      status: row.status as ProductStatus, featured: row.featured ?? false,
      mlItemId: row.mlItemId, images: row.images ?? [],
      createdAt: row.createdAt, updatedAt: row.updatedAt,
    } as ProductProps);
  }
}
