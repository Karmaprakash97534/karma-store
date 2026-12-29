package com.karvio.product.catalogue;

import java.util.Collection;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface ProductRepository extends MongoRepository<ProductDocument, String> {
    Page<ProductDocument> findByActiveTrueAndApprovalStatusIn(
            Collection<String> approvalStatuses, Pageable pageable);
}