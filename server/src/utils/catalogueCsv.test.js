const test = require("node:test");
const assert = require("node:assert/strict");
const { parseCatalogueCsv } = require("./catalogueCsv");

test("CSV parser maps headers and preserves quoted commas", () => {
  const rows = parseCatalogueCsv('name,category,price,stock,image,assetPermissionEvidenceUrl,description\\r\\n"Shirt, premium",Fashion,999,5,https://cdn.example/a.jpg,https://seller.example/permission,"Cotton, soft"\\r\\n');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "Shirt, premium");
  assert.equal(rows[0].description, "Cotton, soft");
  assert.equal(rows[0].stock, "5");
});

test("CSV parser supports escaped quotes, BOM and newlines in quoted cells", () => {
  const rows = parseCatalogueCsv('\\uFEFFname,category,price,stock,image,assetPermissionEvidenceUrl,description\\n"Kids ""Play"" Set",Toys & Baby,499,3,https://cdn.example/a.jpg,https://seller.example/p,"Line one\\nLine two"');
  assert.equal(rows[0].name, 'Kids "Play" Set');
  assert.equal(rows[0].description, "Line one\\nLine two");
});

test("CSV parser rejects missing required columns, duplicate headers and malformed quotes", () => {
  assert.throws(() => parseCatalogueCsv("name,category,price\\nA,Fashion,100"), /missing required columns/);
  assert.throws(() => parseCatalogueCsv("name,name,category,price,stock,image,assetPermissionEvidenceUrl\\nA,A,Fashion,100,1,https://cdn.example/a,https://seller.example/p"), /duplicate/);
  assert.throws(() => parseCatalogueCsv('name,category,price,stock,image,assetPermissionEvidenceUrl\\n"broken,Fashion,1,1,https://cdn.example/a,https://seller.example/p'), /unterminated/);
  assert.throws(() => parseCatalogueCsv('name,category,price,stock,image,assetPermissionEvidenceUrl\\n"closed"x,Fashion,1,1,https://cdn.example/a,https://seller.example/p'), /after a closing/);
});

test("CSV parser rejects row width mismatch", () => {
  assert.throws(() => parseCatalogueCsv("name,category,price,stock,image,assetPermissionEvidenceUrl\\nA,Fashion,100,2,https://cdn.example/a,https://seller.example/p,extra"), /cells/);
});
