package com.karvio.product.catalogue;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

/** Prefix index for catalogue autocomplete. Rebuilt from approved active products per request. */
public final class ProductSearchTrie {
    private static final class Node {
        private final Map<Character, Node> children = new TreeMap<>();
        private final List<String> matches = new ArrayList<>();
    }

    private final Node root = new Node();

    public void insert(String productName) {
        if (productName == null || productName.isBlank()) return;
        String normalized = normalize(productName);
        Node current = root;
        for (char character : normalized.toCharArray()) {
            current = current.children.computeIfAbsent(character, ignored -> new Node());
            if (current.matches.size() < 10 && !current.matches.contains(productName)) {
                current.matches.add(productName);
            }
        }
    }

    public List<String> suggest(String prefix, int limit) {
        if (prefix == null || prefix.isBlank() || limit < 1) return List.of();
        Node current = root;
        for (char character : normalize(prefix).toCharArray()) {
            current = current.children.get(character);
            if (current == null) return List.of();
        }
        return current.matches.stream().limit(Math.min(limit, 10)).toList();
    }

    private static String normalize(String value) {
        return Normalizer.normalize(value.trim(), Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT);
    }
}