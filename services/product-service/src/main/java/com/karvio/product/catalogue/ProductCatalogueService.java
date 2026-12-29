package com.karvio.product.catalogue;

import java.util.List;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ProductCatalogueService {
    private static final List<String> PUBLIC_STATUSES = List.of("approved");
    private final ProductRepository repository;

    public ProductCatalogueService(ProductRepository repository) {
        this.repository = repository;
    }

    public List<ProductDocument> findPublicProducts(int page, int size) {
        return repository.findByActiveTrueAndApprovalStatusIn(
                PUBLIC_STATUSES, PageRequest.of(page, Math.min(size, 100))).getContent();
    }

    public ProductPurchaseView findPurchasableProduct(String productId) {
        ProductDocument product = repository.findById(productId)
                .filter(ProductDocument::active)
                .filter(item -> PUBLIC_STATUSES.contains(item.approvalStatus()))
                .filter(item -> item.price() != null && item.price().signum() > 0)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product is not available"));
        return ProductPurchaseView.from(product);
    }

    public List<String> suggest(String prefix, int limit) {
        ProductSearchTrie trie = new ProductSearchTrie();
        repository.findByActiveTrueAndApprovalStatusIn(
                PUBLIC_STATUSES, PageRequest.of(0, 500))
                .forEach(product -> trie.insert(product.name()));
        return trie.suggest(prefix, limit);
    }
}
