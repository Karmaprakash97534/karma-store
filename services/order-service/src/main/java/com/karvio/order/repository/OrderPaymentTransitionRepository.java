package com.karvio.order.repository;

import java.util.Set;
import com.karvio.order.model.OrderPaymentStatus;

public interface OrderPaymentTransitionRepository {
    boolean transitionPaymentStatus(String orderId, Set<OrderPaymentStatus> allowedStatuses,
                                    OrderPaymentStatus nextStatus, String providerPaymentId);
}
