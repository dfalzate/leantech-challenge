import { describe, expect, it } from 'vitest'
import { OrderModel } from '#src/modules/orders/models/order.model.ts'
import { saveOrder } from '#src/modules/orders/services/orders.service.ts'
import { useTestDatabases } from '../../../helpers/databases.ts'
import { buildOrder } from '../../../helpers/orders.ts'

describe('orders service', () => {
  useTestDatabases()

  describe('saveOrder', () => {
    it('writes the order document', async () => {
      await saveOrder(buildOrder())

      expect(await OrderModel.countDocuments()).toBe(1)
    })

    it('treats a second write of the same order id as already written', async () => {
      await saveOrder(buildOrder())

      await expect(saveOrder(buildOrder())).resolves.toBeUndefined()
      expect(await OrderModel.countDocuments()).toBe(1)
    })

    it('rejects a different order for the same reservation, which would be a bug', async () => {
      await saveOrder(buildOrder())

      await expect(
        saveOrder(buildOrder({ _id: '00000000-0000-7000-8000-00000000a002' })),
      ).rejects.toMatchObject({ code: 11000 })
      expect(await OrderModel.countDocuments()).toBe(1)
    })
  })
})
