require "minitest/autorun"
require_relative "../lib/karvio/campaign"

class CampaignTest < Minitest::Test
  def valid_campaign
    {
      title: "Winter Offers", slug: "winter-offers", category: "Fashion",
      starts_at: "2026-12-01T00:00:00+05:30", ends_at: "2027-01-01T00:00:00+05:30",
      cta_label: "Shop now", cta_path: "/category/fashion"
    }
  end

  def test_normalizes_campaign_fields
    result = Karvio::Campaign.normalize(valid_campaign)
    assert_equal "Winter Offers", result["title"]
    assert_equal "fashion", result["category"]
    assert_equal "winter-offers", result["slug"]
  end

  def test_rejects_external_and_protocol_relative_cta_urls
    ["https://evil.example", "//evil.example/path"].each do |path|
      assert_raises(ArgumentError) { Karvio::Campaign.normalize(valid_campaign.merge(cta_path: path)) }
    end
  end

  def test_rejects_invalid_window
    assert_raises(ArgumentError) do
      Karvio::Campaign.normalize(valid_campaign.merge(ends_at: "2026-11-01T00:00:00+05:30"))
    end
  end

  def test_checks_schedule_window
    assert Karvio::Campaign.active?(valid_campaign, at: "2026-12-20T12:00:00+05:30")
    refute Karvio::Campaign.active?(valid_campaign, at: "2027-01-01T00:00:00+05:30")
  end
end
