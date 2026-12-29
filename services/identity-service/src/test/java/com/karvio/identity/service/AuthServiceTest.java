package com.karvio.identity.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Optional;
import com.karvio.identity.api.AuthDtos.LoginRequest;
import com.karvio.identity.api.AuthDtos.RegisterRequest;
import com.karvio.identity.model.AccountRole;
import com.karvio.identity.model.UserAccount;
import com.karvio.identity.repository.UserAccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.web.server.ResponseStatusException;

class AuthServiceTest {
    private UserAccountRepository users;
    private PasswordEncoder passwords;
    private JwtEncoder jwtEncoder;
    private AuthService service;

    @BeforeEach
    void setUp() {
        users = org.mockito.Mockito.mock(UserAccountRepository.class);
        passwords = org.mockito.Mockito.mock(PasswordEncoder.class);
        jwtEncoder = org.mockito.Mockito.mock(JwtEncoder.class);
        service = new AuthService(users, passwords, jwtEncoder, 3600);
        when(jwtEncoder.encode(any())).thenReturn(Jwt.withTokenValue("signed-test-token")
            .header("alg", "HS256").subject("person@example.com").build());
    }

    @Test
    void registrationCreatesCustomerAndReturnsBearerToken() {
        RegisterRequest request = new RegisterRequest(" Person@Example.com ", "strong-password-123");
        when(users.existsByEmailIgnoreCase("person@example.com")).thenReturn(false);
        when(passwords.encode(request.password())).thenReturn("bcrypt-hash");
        when(users.save(any(UserAccount.class))).thenAnswer(invocation -> invocation.getArgument(0));

        var response = service.register(request);

        assertEquals("signed-test-token", response.accessToken());
        assertEquals("Bearer", response.tokenType());
        assertEquals(AccountRole.CUSTOMER, response.role());
        verify(users).save(any(UserAccount.class));
    }

    @Test
    void duplicateRegistrationReturnsConflict() {
        when(users.existsByEmailIgnoreCase("person@example.com")).thenReturn(true);
        var error = assertThrows(ResponseStatusException.class,
            () -> service.register(new RegisterRequest("person@example.com", "strong-password-123")));
        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        verify(users, never()).save(any(UserAccount.class));
    }

    @Test
    void loginRejectsIncorrectPassword() {
        UserAccount user = new UserAccount("person@example.com", "stored-hash", AccountRole.CUSTOMER, Instant.now());
        when(users.findByEmailIgnoreCase("person@example.com")).thenReturn(Optional.of(user));
        when(passwords.matches("wrong-password", "stored-hash")).thenReturn(false);

        var error = assertThrows(ResponseStatusException.class,
            () -> service.login(new LoginRequest("person@example.com", "wrong-password")));
        assertEquals(HttpStatus.UNAUTHORIZED, error.getStatusCode());
    }

    @Test
    void loginIssuesTokenForValidCredentials() {
        UserAccount user = new UserAccount("person@example.com", "stored-hash", AccountRole.CUSTOMER, Instant.now());
        when(users.findByEmailIgnoreCase("person@example.com")).thenReturn(Optional.of(user));
        when(passwords.matches("strong-password-123", "stored-hash")).thenReturn(true);

        var response = service.login(new LoginRequest("person@example.com", "strong-password-123"));
        assertEquals("signed-test-token", response.accessToken());
        assertEquals(AccountRole.CUSTOMER, response.role());
    }
}