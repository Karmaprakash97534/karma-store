package com.karvio.order.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.mongodb.repository.MongoRepository;
import com.karvio.order.model.OrderDocument;

public interface OrderRepository extends MongoRepository<OrderDocument, String>, OrderPaymentTransitionRepository {
    Optional<OrderDocument> findByCustomerIdAndIdempotencyKey(String customerId, String idempotencyKey);
    List<OrderDocument> findAllByCustomerIdOrderByCreatedAtDesc(String customerId);
}
