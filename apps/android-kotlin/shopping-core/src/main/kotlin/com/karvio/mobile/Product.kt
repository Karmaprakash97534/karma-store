package com.karvio.mobile

data class Product(
    val id: String,
    val title: String,
    val displayPrice: Long,
    val currency: String,
    val inStock: Boolean
) {
    init {
        require(id.isNotBlank()) { "Product id is required" }
        require(title.isNotBlank()) { "Product title is required" }
        require(displayPrice >= 0) { "Display price cannot be negative" }
        require(currency.matches(Regex("[A-Z]{3}"))) { "Currency must be a three-letter uppercase code" }
    }
}

data class CartLine(val product: Product, val quantity: Int) {
    init {
        require(quantity in 1..99) { "Quantity must be between 1 and 99" }
    }

    val estimatedSubtotal: Long
        get() = Math.multiplyExact(product.displayPrice, quantity.toLong())
}

data class CartSummary(val currency: String, val itemCount: Int, val estimatedSubtotal: Long)

object CartCalculator {
    /**
     * Client-side display estimate only. The server must recalculate prices,
     * stock, discounts, shipping and payable total before checkout.
     */
    fun summarize(lines: List<CartLine>): CartSummary {
        require(lines.isNotEmpty()) { "Cart cannot be empty" }
        val currencies = lines.map { it.product.currency }.distinct()
        require(currencies.size == 1) { "Cart items must use one currency" }

        val count = lines.fold(0) { total, line -> Math.addExact(total, line.quantity) }
        val subtotal = lines.fold(0L) { total, line ->
            Math.addExact(total, line.estimatedSubtotal)
        }
        return CartSummary(currencies.single(), count, subtotal)
    }
}
