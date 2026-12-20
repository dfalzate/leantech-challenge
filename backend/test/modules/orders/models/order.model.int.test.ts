import { describe, expect, it } from 'vitest'
import { OrderModel } from '#src/modules/orders/models/order.model.ts'
import { useTestDatabases } from '../../../helpers/databases.ts'
import { buildOrder } from '../../../helpers/orders.ts'

describe('OrderModel', () => {
  useTestDatabases()

  it('builds the unique reservationId index', async () => {
    const indexes = await OrderModel.listIndexes()

    expect(indexes).toContainEqual(
      expect.objectContaining({ key: { reservationId: 1 }, unique: true }),
    )
  })

  it('rejects a second order for the same reservation', async () => {
    await OrderModel.create(buildOrder())

    await expect(
      OrderModel.create(
        buildOrder({ _id: '00000000-0000-7000-8000-00000000a002' }),
      ),
    ).rejects.toMatchObject({ code: 11000 })
    expect(await OrderModel.countDocuments()).toBe(1)
  })

  it('rejects writing the same order id twice, so a retried write is detectable', async () => {
    await OrderModel.create(buildOrder())

    await expect(OrderModel.create(buildOrder())).rejects.toMatchObject({
      code: 11000,
    })
    expect(await OrderModel.countDocuments()).toBe(1)
  })

  it('rejects a non-integer quantity', async () => {
    await expect(
      OrderModel.create(buildOrder({ quantity: 1.5 })),
    ).rejects.toMatchObject({ name: 'ValidationError' })
  })
})
