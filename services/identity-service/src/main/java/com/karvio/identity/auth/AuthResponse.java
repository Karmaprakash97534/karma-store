package com.karvio.identity.auth;

import java.time.Instant;

public record AuthResponse(String accessToken, String tokenType, long expiresIn,
                           String userId, String email, String role, Instant issuedAt) {}
