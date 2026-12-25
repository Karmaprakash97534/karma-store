package Karvio::LegacyProduct;
use strict;
use warnings;
use Exporter qw(import);
our @EXPORT_OK = qw(normalize_product);

sub _first_value {
    my ($row, @keys) = @_;
    for my $key (@keys) {
        return $row->{$key} if exists $row->{$key} && defined $row->{$key} && $row->{$key} ne '';
    }
    return undef;
}

sub normalize_product {
    my ($row) = @_;
    die "product row must be an object" unless ref($row) eq 'HASH';

    my $sku = _first_value($row, qw(sku SKU product_code));
    my $name = _first_value($row, qw(name product_name title));
    my $category = _first_value($row, qw(category category_name));
    my $price = _first_value($row, qw(price selling_price amount));
    my $currency = _first_value($row, qw(currency currency_code));
    my $stock = _first_value($row, qw(stock quantity inventory));

    die "SKU is required or invalid" unless defined $sku && $sku =~ /\A[A-Za-z0-9_-]{2,64}\z/;
    die "name is required" unless defined $name && $name =~ /\S/ && length($name) <= 160;
    die "category is required" unless defined $category && $category =~ /\S/ && length($category) <= 80;
    die "price must be a non-negative decimal" unless defined $price && $price =~ /\A(?:0|[1-9]\d*)(?:\.\d{1,2})?\z/;
    die "currency must be a three-letter code" unless defined $currency && $currency =~ /\A[A-Za-z]{3}\z/;
    die "stock must be a non-negative integer" unless defined $stock && $stock =~ /\A(?:0|[1-9]\d*)\z/;

    return {
        sku => $sku,
        name => $name =~ s/^\s+|\s+$//gr,
        category => lc($category =~ s/^\s+|\s+$//gr),
        price => $price,
        currency => uc($currency),
        stock => 0 + $stock
    };
}

1;
