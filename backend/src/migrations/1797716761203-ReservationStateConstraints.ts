import type { MigrationInterface, QueryRunner } from 'typeorm'

export class ReservationStateConstraints1797716761203 implements MigrationInterface {
  name = 'ReservationStateConstraints1797716761203'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "reservations"
            ADD "confirmed_at" TIMESTAMP WITH TIME ZONE
        `)
    // Written by hand: TypeORM matches CHECK constraints by name, so it can't see an expression change
    await queryRunner.query(`
            ALTER TABLE "reservations" DROP CONSTRAINT "ck_reservations_status"
        `)
    await queryRunner.query(`
            ALTER TABLE "reservations"
            ADD CONSTRAINT "ck_reservations_status" CHECK (
                    "status" IN ('HELD', 'CONFIRMED', 'CANCELLED')
                )
        `)
    await queryRunner.query(`
            ALTER TABLE "reservations"
            ADD CONSTRAINT "ck_reservations_synced_only_when_confirmed" CHECK (
                    "order_synced_at" IS NULL
                    OR "status" = 'CONFIRMED'
                )
        `)
    await queryRunner.query(`
            ALTER TABLE "reservations"
            ADD CONSTRAINT "ck_reservations_confirmed_has_order" CHECK (
                    ("status" = 'CONFIRMED') = (
                        "order_id" IS NOT NULL
                        AND "confirmed_at" IS NOT NULL
                    )
                )
        `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "reservations" DROP CONSTRAINT "ck_reservations_confirmed_has_order"
        `)
    await queryRunner.query(`
            ALTER TABLE "reservations" DROP CONSTRAINT "ck_reservations_synced_only_when_confirmed"
        `)
    await queryRunner.query(`
            ALTER TABLE "reservations" DROP CONSTRAINT "ck_reservations_status"
        `)
    await queryRunner.query(`
            ALTER TABLE "reservations"
            ADD CONSTRAINT "ck_reservations_status" CHECK (
                    "status" IN ('HELD', 'CONFIRMED', 'CANCELLED', 'EXPIRED')
                )
        `)
    await queryRunner.query(`
            ALTER TABLE "reservations" DROP COLUMN "confirmed_at"
        `)
  }
}
