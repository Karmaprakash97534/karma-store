package com.karvio.identity.auth;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.karvio.identity.user.IdentityUser;
import com.karvio.identity.user.IdentityUserRepository;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.web.server.ResponseStatusException;

class AuthServiceTest {
    private IdentityUserRepository users;
    private PasswordEncoder passwords;
    private JwtEncoder jwtEncoder;
    private AuthService service;

    @BeforeEach
    void setUp() {
        users = mock(IdentityUserRepository.class);
        passwords = mock(PasswordEncoder.class);
        jwtEncoder = mock(JwtEncoder.class);
        service = new AuthService(users, passwords, jwtEncoder, 3600);
    }

    @Test
    void registrationRejectsExistingEmailBeforeSaving() {
        when(users.findByEmail("test@example.com")).thenReturn(Optional.of(
            new IdentityUser("test@example.com", "hash", "CUSTOMER", Instant.now())));
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.register(new AuthRequests.Register("TEST@example.com", "StrongPass123")));
        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        verify(users, never()).save(any());
    }

    @Test
    void loginUsesSameErrorForUnknownEmail() {
        when(users.findByEmail("missing@example.com")).thenReturn(Optional.empty());
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.login(new AuthRequests.Login("missing@example.com", "StrongPass123")));
        assertEquals(HttpStatus.UNAUTHORIZED, error.getStatusCode());
        verify(passwords, never()).matches(any(), any());
    }

    @Test
    void duplicateKeyRaceReturnsConflict() {
        when(users.findByEmail("race@example.com")).thenReturn(Optional.empty());
        when(passwords.encode("StrongPass123")).thenReturn("hash");
        when(users.save(any())).thenThrow(new DuplicateKeyException("duplicate"));
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.register(new AuthRequests.Register("race@example.com", "StrongPass123")));
        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
    }

    @Test
    void tokenTtlOutsideAllowedRangeIsRejected() {
        assertThrows(IllegalArgumentException.class,
            () -> new AuthService(users, passwords, jwtEncoder, 60));
    }
}
