#!/usr/bin/env perl
use strict;
use warnings;
use JSON::PP qw(decode_json encode_json);
use FindBin;
use lib "$FindBin::Bin/../lib";
use Karvio::LegacyProduct qw(normalize_product);

while (my $line = <STDIN>) {
    next if $line =~ /^\s*$/;
    my $result;
    eval {
        my $row = decode_json($line);
        my $product = normalize_product($row);
        $result = { ok => JSON::PP::true, product => $product };
        1;
    } or do {
        my $error = $@ || 'invalid input';
        $error =~ s/\s+\z//;
        $result = { ok => JSON::PP::false, error => $error };
    };
    print encode_json($result), "\n";
}
