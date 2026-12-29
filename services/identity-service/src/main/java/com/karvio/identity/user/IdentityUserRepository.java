package com.karvio.identity.user;

import java.util.Optional;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface IdentityUserRepository extends MongoRepository<IdentityUser, String> {
    Optional<IdentityUser> findByEmail(String email);
}
