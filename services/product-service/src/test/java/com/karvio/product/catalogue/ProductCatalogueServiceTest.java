package com.karvio.product.catalogue;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.math.BigDecimal;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class ProductCatalogueServiceTest {
    private final ProductRepository repository = mock(ProductRepository.class);
    private final ProductCatalogueService service = new ProductCatalogueService(repository);

    @Test
    void returnsOnlyTrustedPurchaseFieldsForApprovedActiveProduct() {
        var product = new ProductDocument("p-1", "Cotton Shirt", "cotton-shirt", "KARVIO",
                "Fashion", new BigDecimal("499.00"), true, "approved");
        when(repository.findById("p-1")).thenReturn(Optional.of(product));

        ProductPurchaseView result = service.findPurchasableProduct("p-1");

        assertEquals("p-1", result.id());
        assertEquals("Cotton Shirt", result.name());
        assertEquals(new BigDecimal("499.00"), result.price());
    }

    @Test
    void hidesInactiveProductsFromCheckout() {
        var product = new ProductDocument("p-2", "Hidden", "hidden", "Brand", "Fashion",
                new BigDecimal("100.00"), false, "approved");
        when(repository.findById("p-2")).thenReturn(Optional.of(product));
        assertThrows(ResponseStatusException.class, () -> service.findPurchasableProduct("p-2"));
    }

    @Test
    void hidesUnapprovedProductsFromCheckout() {
        var product = new ProductDocument("p-3", "Pending", "pending", "Brand", "Fashion",
                new BigDecimal("100.00"), true, "pending");
        when(repository.findById("p-3")).thenReturn(Optional.of(product));
        assertThrows(ResponseStatusException.class, () -> service.findPurchasableProduct("p-3"));
    }

    @Test
    void hidesProductsWithoutValidPriceFromCheckout() {
        var product = new ProductDocument("p-4", "No Price", "no-price", "Brand", "Fashion",
                BigDecimal.ZERO, true, "approved");
        when(repository.findById("p-4")).thenReturn(Optional.of(product));
        assertThrows(ResponseStatusException.class, () -> service.findPurchasableProduct("p-4"));
    }
}
