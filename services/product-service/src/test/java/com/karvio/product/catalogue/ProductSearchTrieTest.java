package com.karvio.product.catalogue;

import static org.junit.jupiter.api.Assertions.assertEquals;
import java.util.List;
import org.junit.jupiter.api.Test;

class ProductSearchTrieTest {
    @Test
    void suggestsProductsByCaseInsensitivePrefix() {
        ProductSearchTrie trie = new ProductSearchTrie();
        trie.insert("Samsung Galaxy");
        trie.insert("Samsung TV");
        trie.insert("Apple iPhone");

        assertEquals(List.of("Samsung Galaxy", "Samsung TV"), trie.suggest("sam", 8));
    }

    @Test
    void normalizesCompatibilityCharactersAndWhitespace() {
        ProductSearchTrie trie = new ProductSearchTrie();
        trie.insert("ACME India");

        assertEquals(List.of("ACME India"), trie.suggest("ＡＣＭＥ", 5));
        assertEquals(List.of(), trie.suggest("   ", 5));
    }

    @Test
    void capsSuggestionsAndIgnoresInvalidLimits() {
        ProductSearchTrie trie = new ProductSearchTrie();
        for (int index = 0; index < 15; index++) trie.insert("Phone " + index);

        assertEquals(10, trie.suggest("phone", 50).size());
        assertEquals(List.of(), trie.suggest("phone", 0));
    }
}