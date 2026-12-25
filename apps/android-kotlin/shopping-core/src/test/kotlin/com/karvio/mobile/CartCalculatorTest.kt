package com.karvio.mobile

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class CartCalculatorTest {
    private fun product(id: String, price: Long, currency: String = "INR") =
        Product(id, "Demo $id", price, currency, inStock = true)

    @Test
    fun calculatesDisplaySubtotalAndItemCount() {
        val summary = CartCalculator.summarize(
            listOf(CartLine(product("shirt", 799), 2), CartLine(product("cap", 299), 1))
        )
        assertEquals("INR", summary.currency)
        assertEquals(3, summary.itemCount)
        assertEquals(1897L, summary.estimatedSubtotal)
    }

    @Test
    fun rejectsMixedCurrencies() {
        assertFailsWith<IllegalArgumentException> {
            CartCalculator.summarize(
                listOf(CartLine(product("one", 100, "INR"), 1), CartLine(product("two", 2, "USD"), 1))
            )
        }
    }

    @Test
    fun rejectsEmptyCart() {
        assertFailsWith<IllegalArgumentException> { CartCalculator.summarize(emptyList()) }
    }

    @Test
    fun rejectsInvalidQuantityAndNegativePrice() {
        assertFailsWith<IllegalArgumentException> { CartLine(product("one", 100), 0) }
        assertFailsWith<IllegalArgumentException> { product("bad", -1) }
    }

    @Test
    fun detectsLongOverflow() {
        assertFailsWith<ArithmeticException> {
            CartLine(product("large", Long.MAX_VALUE), 2).estimatedSubtotal
        }
    }
}
