package com.karvio.product.catalogue;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class ProductControllerTest {

    @Test
    void rejectsPurchaseLookupWhenServiceTokenIsMissing() {
        ProductCatalogueService catalogue = mock(ProductCatalogueService.class);
        ProductController controller = new ProductController(catalogue, "high-entropy-secret");

        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
                () -> controller.getPurchasableProduct("p-1", null));

        assertEquals(401, exception.getStatusCode().value());
        verifyNoInteractions(catalogue);
    }

    @Test
    void rejectsPurchaseLookupWhenServiceTokenIsIncorrect() {
        ProductCatalogueService catalogue = mock(ProductCatalogueService.class);
        ProductController controller = new ProductController(catalogue, "high-entropy-secret");

        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
                () -> controller.getPurchasableProduct("p-1", "incorrect-secret"));

        assertEquals(401, exception.getStatusCode().value());
        verifyNoInteractions(catalogue);
    }

    @Test
    void rejectsEveryPurchaseLookupWhenExpectedTokenIsNotConfigured() {
        ProductCatalogueService catalogue = mock(ProductCatalogueService.class);
        ProductController controller = new ProductController(catalogue, "");

        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
                () -> controller.getPurchasableProduct("p-1", "any-token"));

        assertEquals(401, exception.getStatusCode().value());
        verifyNoInteractions(catalogue);
    }

    @Test
    void returnsPurchaseViewForValidServiceToken() {
        ProductCatalogueService catalogue = mock(ProductCatalogueService.class);
        ProductPurchaseView expected = new ProductPurchaseView("p-1", "Cotton Shirt", new BigDecimal("499.00"));
        when(catalogue.findPurchasableProduct("p-1")).thenReturn(expected);
        ProductController controller = new ProductController(catalogue, "high-entropy-secret");

        ProductPurchaseView actual = controller.getPurchasableProduct("p-1", "high-entropy-secret");

        assertEquals(expected, actual);
        verify(catalogue).findPurchasableProduct("p-1");
    }
}
