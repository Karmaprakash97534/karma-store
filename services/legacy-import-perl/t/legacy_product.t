use strict;
use warnings;
use Test::More;
use FindBin;
use lib "$FindBin::Bin/../lib";
use Karvio::LegacyProduct qw(normalize_product);

my $product = normalize_product({
    product_code => 'TEE-001', product_name => '  Cotton Tee  ',
    category_name => 'Fashion', selling_price => '499.00',
    currency_code => 'inr', quantity => '12'
});
is($product->{sku}, 'TEE-001', 'maps legacy SKU');
is($product->{name}, 'Cotton Tee', 'trims product name');
is($product->{category}, 'fashion', 'normalizes category');
is($product->{currency}, 'INR', 'normalizes currency');
is($product->{stock}, 12, 'converts stock to integer');

eval { normalize_product({ sku => 'X', name => 'Bad', category => 'x', price => '-1', currency => 'INR', stock => '0' }) };
like($@, qr/SKU is required or invalid/, 'rejects malformed SKU before other fields');

eval { normalize_product({ sku => 'SKU-2', name => 'Good', category => 'x', price => '-1', currency => 'INR', stock => '0' }) };
like($@, qr/price must be a non-negative decimal/, 'rejects negative price');

done_testing();
