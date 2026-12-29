package com.karvio.product.catalogue;

import java.util.List;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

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

    public ProductDocument getPublicProduct(String productId) {
        return repository.findById(productId)
                .filter(ProductDocument::active)
                .filter(product -> PUBLIC_STATUSES.contains(product.approvalStatus()))
                .orElseThrow(() -> new ProductUnavailableException(productId));
    }

    public List<String> suggest(String prefix, int limit) {
        ProductSearchTrie trie = new ProductSearchTrie();
        repository.findByActiveTrueAndApprovalStatusIn(
                PUBLIC_STATUSES, PageRequest.of(0, 500))
                .forEach(product -> trie.insert(product.name()));
        return trie.suggest(prefix, limit);
    }
}