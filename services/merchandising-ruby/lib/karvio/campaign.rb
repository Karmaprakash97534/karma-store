require "date"
require "uri"

module Karvio
  class Campaign
    REQUIRED = %w[title slug category starts_at ends_at cta_label cta_path].freeze

    def self.normalize(input)
      raise ArgumentError, "campaign must be an object" unless input.is_a?(Hash)

      data = input.transform_keys(&:to_s)
      missing = REQUIRED.select { |key| data[key].nil? || data[key].to_s.strip.empty? }
      raise ArgumentError, "missing fields: #{missing.join(', ')}" unless missing.empty?

      title = data.fetch("title").to_s.strip
      category = data.fetch("category").to_s.strip.downcase
      slug = data.fetch("slug").to_s.strip.downcase
      cta_label = data.fetch("cta_label").to_s.strip
      raise ArgumentError, "title is too long" if title.length > 100
      raise ArgumentError, "category is invalid" unless category.match?(/\A[a-z0-9-]{2,40}\z/)
      raise ArgumentError, "slug is invalid" unless slug.match?(/\A[a-z0-9]+(?:-[a-z0-9]+)*\z/)
      raise ArgumentError, "CTA label is too long" if cta_label.length > 32

      starts_at = DateTime.iso8601(data.fetch("starts_at").to_s)
      ends_at = DateTime.iso8601(data.fetch("ends_at").to_s)
      raise ArgumentError, "ends_at must be after starts_at" unless ends_at > starts_at

      path = data.fetch("cta_path").to_s.strip
      uri = URI.parse(path)
      unless uri.is_a?(URI::HTTP) && uri.host.nil? && path.start_with?("/") && !path.start_with?("//") && !path.include?("\\")
        raise ArgumentError, "CTA path must be a safe relative path"
      end

      {
        "title" => title,
        "slug" => slug,
        "category" => category,
        "starts_at" => starts_at.iso8601,
        "ends_at" => ends_at.iso8601,
        "cta_label" => cta_label,
        "cta_path" => path
      }
    rescue Date::Error, URI::InvalidURIError
      raise ArgumentError, "invalid date or CTA path"
    end

    def self.active?(campaign, at: DateTime.now)
      moment = at.is_a?(DateTime) ? at : DateTime.iso8601(at.to_s)
      normalized = normalize(campaign)
      moment >= DateTime.iso8601(normalized.fetch("starts_at")) &&
        moment < DateTime.iso8601(normalized.fetch("ends_at"))
    end
  end
end
