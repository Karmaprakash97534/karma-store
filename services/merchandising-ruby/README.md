# KARVIO Ruby merchandising utility

A small internal Ruby library for validating and normalizing campaign/banner metadata before a merchandising operator publishes it.

## Run tests

Requires Ruby 3.3+ and Bundler:

```bash
bundle install
bundle exec ruby -Itest test/campaign_test.rb
```

## Contract

The utility validates campaign title, slug, category, ISO-8601 schedule, CTA label and a same-site relative CTA path. It rejects external/protocol-relative destinations and invalid time windows. `active?` uses a start-inclusive, end-exclusive schedule.

This is an internal validation library only. It has no public HTTP endpoint, authentication, database access, image hosting, publishing capability or production storefront integration. A trusted publishing workflow must still enforce authorization and revalidate content.
