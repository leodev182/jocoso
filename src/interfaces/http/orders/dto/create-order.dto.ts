import { IsArray, IsUUID, IsInt, Min, ValidateNested, IsOptional, IsEnum } from 'class-validator';
import { Type } from 'class-transformer';
import { DeliveryMethod } from '../../../../domain/orders/entities/order.entity';

class OrderItemDto {
  @IsUUID() variantId: string;
  @IsInt() @Min(1) quantity: number;
}

export class CreateOrderDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => OrderItemDto)
  items: OrderItemDto[];

  @IsOptional() @IsUUID() addressId?: string;

  @IsOptional() @IsEnum(DeliveryMethod) deliveryMethod?: DeliveryMethod;
}
