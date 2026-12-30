package com.karvio.identity.auth;

import com.karvio.identity.user.IdentityUser;
import com.karvio.identity.user.IdentityUserRepository;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AuthService {
    private final IdentityUserRepository users;
    private final PasswordEncoder passwords;
    private final JwtEncoder jwtEncoder;
    private final long ttlSeconds;

    public AuthService(IdentityUserRepository users, PasswordEncoder passwords, JwtEncoder jwtEncoder,
                       @Value("${karvio.security.token-ttl-seconds:3600}") long ttlSeconds) {
        if (ttlSeconds < 300 || ttlSeconds > 86400) {
            throw new IllegalArgumentException("JWT token TTL must be between 300 and 86400 seconds.");
        }
        this.users = users;
        this.passwords = passwords;
        this.jwtEncoder = jwtEncoder;
        this.ttlSeconds = ttlSeconds;
    }

    public AuthResponse register(AuthRequests.Register request) {
        String email = normalize(request.email());
        if (users.findByEmail(email).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }
        IdentityUser user = new IdentityUser(email, passwords.encode(request.password()), "CUSTOMER", Instant.now());
        try {
            user = users.save(user);
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }
        return issue(user);
    }

    public AuthResponse login(AuthRequests.Login request) {
        String email = normalize(request.email());
        IdentityUser user = users.findByEmail(email)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password."));
        if (!passwords.matches(request.password(), user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
        }
        return issue(user);
    }

    private AuthResponse issue(IdentityUser user) {
        Instant now = Instant.now();
        Instant expiresAt = now.plus(ttlSeconds, ChronoUnit.SECONDS);
        JwtClaimsSet claims = JwtClaimsSet.builder()
            .issuer("karvio-identity-service")
            .issuedAt(now)
            .expiresAt(expiresAt)
            .subject(user.getId())
            .claim("email", user.getEmail())
            .claim("roles", List.of(user.getRole()))
            .build();
        String token = jwtEncoder.encode(JwtEncoderParameters.from(
            org.springframework.security.oauth2.jwt.JwsHeader.with(MacAlgorithm.HS256).build(), claims
        )).getTokenValue();
        return new AuthResponse(token, "Bearer", ttlSeconds, user.getId(), user.getEmail(), user.getRole(), now);
    }

    private String normalize(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
