import type { MigrationInterface, QueryRunner } from 'typeorm'

export class InitialSchema1797713077858 implements MigrationInterface {
  name = 'InitialSchema1797713077858'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "ticket_tiers" (
                "id" uuid NOT NULL DEFAULT uuidv7(),
                "event_id" uuid NOT NULL,
                "name" text NOT NULL,
                "price_cents" integer NOT NULL,
                "capacity" integer NOT NULL,
                CONSTRAINT "uq_ticket_tiers_event_name" UNIQUE ("event_id", "name"),
                CONSTRAINT "ck_ticket_tiers_price_non_negative" CHECK ("price_cents" >= 0),
                CONSTRAINT "ck_ticket_tiers_capacity_positive" CHECK ("capacity" > 0),
                CONSTRAINT "PK_917cfec124fa5e8ce04d1e7b865" PRIMARY KEY ("id")
            )
        `)
    await queryRunner.query(`
            CREATE TABLE "events" (
                "id" uuid NOT NULL DEFAULT uuidv7(),
                "name" text NOT NULL,
                "starts_at" TIMESTAMP WITH TIME ZONE NOT NULL,
                "location" text NOT NULL,
                "description" text NOT NULL,
                CONSTRAINT "PK_40731c7151fe4be3116e45ddf73" PRIMARY KEY ("id")
            )
        `)
    await queryRunner.query(`
            CREATE TABLE "reservations" (
                "id" uuid NOT NULL DEFAULT uuidv7(),
                "tier_id" uuid NOT NULL,
                "quantity" integer NOT NULL,
                "unit_price_cents" integer NOT NULL,
                "customer_name" text NOT NULL,
                "customer_email" text NOT NULL,
                "status" text NOT NULL,
                "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "order_id" uuid,
                "order_synced_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "UQ_82ff9434d944488ca3bf1946c42" UNIQUE ("order_id"),
                CONSTRAINT "ck_reservations_status" CHECK (
                    "status" IN ('HELD', 'CONFIRMED', 'CANCELLED', 'EXPIRED')
                ),
                CONSTRAINT "ck_reservations_unit_price_non_negative" CHECK ("unit_price_cents" >= 0),
                CONSTRAINT "ck_reservations_quantity_positive" CHECK ("quantity" > 0),
                CONSTRAINT "PK_da95cef71b617ac35dc5bcda243" PRIMARY KEY ("id")
            )
        `)
    await queryRunner.query(`
            CREATE INDEX "ix_reservations_tier_counted" ON "reservations" ("tier_id")
            WHERE "status" IN ('HELD', 'CONFIRMED')
        `)
    await queryRunner.query(`
            ALTER TABLE "ticket_tiers"
            ADD CONSTRAINT "FK_73e479ba60b35caae8249e94c81" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `)
    await queryRunner.query(`
            ALTER TABLE "reservations"
            ADD CONSTRAINT "FK_c97a6edeeb686e639cb699554a4" FOREIGN KEY ("tier_id") REFERENCES "ticket_tiers"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "reservations" DROP CONSTRAINT "FK_c97a6edeeb686e639cb699554a4"
        `)
    await queryRunner.query(`
            ALTER TABLE "ticket_tiers" DROP CONSTRAINT "FK_73e479ba60b35caae8249e94c81"
        `)
    await queryRunner.query(`
            DROP INDEX "public"."ix_reservations_tier_counted"
        `)
    await queryRunner.query(`
            DROP TABLE "reservations"
        `)
    await queryRunner.query(`
            DROP TABLE "events"
        `)
    await queryRunner.query(`
            DROP TABLE "ticket_tiers"
        `)
  }
}
