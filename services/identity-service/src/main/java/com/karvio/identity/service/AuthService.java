package com.karvio.identity.service;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import com.karvio.identity.api.AuthDtos.AuthResponse;
import com.karvio.identity.api.AuthDtos.LoginRequest;
import com.karvio.identity.api.AuthDtos.RegisterRequest;
import com.karvio.identity.model.AccountRole;
import com.karvio.identity.model.UserAccount;
import com.karvio.identity.repository.UserAccountRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.JwsHeader;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AuthService {
    private final UserAccountRepository users;
    private final PasswordEncoder passwords;
    private final JwtEncoder jwtEncoder;
    private final long tokenTtlSeconds;

    public AuthService(UserAccountRepository users, PasswordEncoder passwords, JwtEncoder jwtEncoder,
                       @Value("${karvio.security.token-ttl-seconds:3600}") long tokenTtlSeconds) {
        this.users = users;
        this.passwords = passwords;
        this.jwtEncoder = jwtEncoder;
        this.tokenTtlSeconds = tokenTtlSeconds;
    }

    public AuthResponse register(RegisterRequest request) {
        String email = normalizeEmail(request.email());
        if (users.existsByEmailIgnoreCase(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists");
        }
        UserAccount user = users.save(new UserAccount(
            email, passwords.encode(request.password()), AccountRole.CUSTOMER, Instant.now()));
        return issueToken(user);
    }

    public AuthResponse login(LoginRequest request) {
        String email = normalizeEmail(request.email());
        UserAccount user = users.findByEmailIgnoreCase(email)
            .filter(candidate -> passwords.matches(request.password(), candidate.getPasswordHash()))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password"));
        return issueToken(user);
    }

    private AuthResponse issueToken(UserAccount user) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
            .issuer("karvio-identity")
            .issuedAt(now)
            .expiresAt(now.plusSeconds(tokenTtlSeconds))
            .subject(user.getEmail())
            .claim("roles", List.of(user.getRole().name()))
            .build();
        String token = jwtEncoder.encode(JwtEncoderParameters.from(
            JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
        return new AuthResponse(token, "Bearer", tokenTtlSeconds, user.getRole());
    }

    private String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }
}