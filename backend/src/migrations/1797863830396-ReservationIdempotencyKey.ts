import type { MigrationInterface, QueryRunner } from 'typeorm'

export class ReservationIdempotencyKey1797863830396 implements MigrationInterface {
  name = 'ReservationIdempotencyKey1797863830396'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "reservations"
            ADD "idempotency_key" text
        `)
    await queryRunner.query(`
            ALTER TABLE "reservations"
            ADD "request_hash" text
        `)
    await queryRunner.query(`
            CREATE UNIQUE INDEX "ux_reservations_idempotency_key" ON "reservations" ("idempotency_key")
            WHERE "idempotency_key" IS NOT NULL
        `)
    await queryRunner.query(`
            ALTER TABLE "reservations"
            ADD CONSTRAINT "ck_reservations_idempotency_pair" CHECK (
                    ("idempotency_key" IS NULL) = ("request_hash" IS NULL)
                )
        `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "reservations" DROP CONSTRAINT "ck_reservations_idempotency_pair"
        `)
    await queryRunner.query(`
            DROP INDEX "public"."ux_reservations_idempotency_key"
        `)
    await queryRunner.query(`
            ALTER TABLE "reservations" DROP COLUMN "request_hash"
        `)
    await queryRunner.query(`
            ALTER TABLE "reservations" DROP COLUMN "idempotency_key"
        `)
  }
}
