import assert from 'node:assert/strict';
import {
  buildStorefrontTrustMetrics,
  mapServiceToEventType,
  mergeStorefrontReviews,
  resolveStorefrontFaqs,
} from '../src/lib/storefront/phase2-helpers';
import {
  resolveStorefrontConfig,
  storefrontConfigSchema,
} from '../src/lib/validations/storefront-config.schema';

function runTests() {
  let passed = 0;

  // 1. Service Card -> Event Type deterministic mapper
  {
    assert.deepEqual(mapServiceToEventType('Wedding', 'Royal Bridal Cinema'), {
      eventType: 'Wedding',
      otherEventType: '',
    });
    assert.deepEqual(mapServiceToEventType('Pre-Wedding', 'Cinematic Couple Shoot'), {
      eventType: 'Pre-Wedding',
      otherEventType: '',
    });
    assert.deepEqual(mapServiceToEventType('Ring Ceremony', 'Engagement Collection'), {
      eventType: 'Engagement',
      otherEventType: '',
    });
    assert.deepEqual(mapServiceToEventType('Maternity', 'Newborn Story'), {
      eventType: 'Maternity & Newborn',
      otherEventType: '',
    });
    assert.deepEqual(mapServiceToEventType('Birthday Party', 'Family Milestone'), {
      eventType: 'Birthday & Family',
      otherEventType: '',
    });
    assert.deepEqual(mapServiceToEventType('Corporate Events', 'Annual Summit'), {
      eventType: 'Corporate Event',
      otherEventType: '',
    });
    assert.deepEqual(mapServiceToEventType('Commercial', 'Product Brand Lookbook'), {
      eventType: 'Fashion / Commercial Shoot',
      otherEventType: '',
    });
    assert.deepEqual(mapServiceToEventType('Sports', 'Championship Finals'), {
      eventType: 'Other',
      otherEventType: 'Sports Coverage',
    });
    assert.deepEqual(mapServiceToEventType('Live Stream', 'Multi-Cam Broadcast'), {
      eventType: 'Other',
      otherEventType: 'Live Streaming',
    });
    passed += 1;
  }

  // 2. Trust Metrics Strip hides cleanly when < 2 real metrics exist, and avoids fake 500+
  {
    const none = buildStorefrontTrustMetrics({
      packagesCount: 0,
      foundedYear: null,
      gmbRating: null,
      city: null,
      state: null,
    });
    assert.equal(none.length, 0);

    const single = buildStorefrontTrustMetrics({
      packagesCount: 3,
      foundedYear: null,
      gmbRating: null,
      city: null,
      state: null,
    });
    assert.equal(single.length, 0);

    const valid = buildStorefrontTrustMetrics({
      foundedYear: 2016,
      packagesCount: 4,
      gmbRating: 4.9,
      gmbReviewCount: 38,
      serviceAreas: 'Pune & Destination',
      currentYear: 2026,
    });
    assert.equal(valid.length, 4);
    assert.equal(valid[0].value, '10+ Years');
    assert.equal(valid[1].value, '4');
    assert.equal(valid[2].value, '4.9 ★');
    assert.equal(valid[3].value, 'Pune & Destination');
    passed += 1;
  }

  // 3. Reviews Carousel hides cleanly when 0 published/GMB reviews exist
  {
    assert.equal(mergeStorefrontReviews([], []).length, 0);
    assert.equal(
      mergeStorefrontReviews([], [
        {
          id: 'draft-1',
          authorName: 'Riya',
          eventType: 'Wedding',
          rating: 5,
          text: 'Draft unpublished review text here',
          dateLabel: 'Dec 2026',
          published: false,
        },
      ]).length,
      0
    );

    const combined = mergeStorefrontReviews(
      [
        {
          id: 'gmb-1',
          authorName: 'Amit K',
          rating: 5,
          text: 'Wonderful team and punctual delivery.',
          relativeTime: '2 weeks ago',
        },
      ],
      [
        {
          id: 'pub-1',
          authorName: 'Sneha P',
          eventType: 'Pre-Wedding',
          rating: 5,
          text: 'Super comfortable shoot experience.',
          dateLabel: 'Nov 2026',
          published: true,
        },
      ]
    );
    assert.equal(combined.length, 2);
    assert.equal(combined[0].sourceLabel, 'Google Maps');
    assert.equal(combined[1].sourceLabel, 'Verified Client');
    passed += 1;
  }

  // 4. FAQ safe studio interpolation & no hardcoded prices/GST/phones
  {
    const defaults = resolveStorefrontFaqs([], 'Aarav Lens Studio');
    assert.equal(defaults.length, 6);
    assert.ok(defaults[0].question.includes('Aarav Lens Studio'));
    const joined = JSON.stringify(defaults);
    assert.ok(!joined.includes('₹'));
    assert.ok(!joined.includes('18%'));
    assert.ok(!/\+91\s?\d{10}/.test(joined));

    const custom = resolveStorefrontFaqs(
      [{ id: 'c1', question: 'Do you cover drone shoots?', answer: 'Yes, DGCA licensed pilots.' }],
      'Aarav Lens Studio'
    );
    assert.equal(custom.length, 1);
    assert.equal(custom[0].question, 'Do you cover drone shoots?');
    passed += 1;
  }

  // 5. Backward compatibility of storefrontConfigSchema with legacy tenant JSON
  {
    const legacy = resolveStorefrontConfig({ theme: 'editorial_ivory', accentColor: 'rose' });
    assert.equal(legacy.theme, 'editorial_ivory');
    assert.equal(legacy.foundedYear, null);
    assert.equal(legacy.serviceAreas, '');
    assert.deepEqual(legacy.testimonials, []);
    assert.equal(legacy.showFaq, true);
    assert.deepEqual(legacy.faqs, []);

    const parsedNew = storefrontConfigSchema.safeParse({
      theme: 'royal_dark',
      accentColor: 'amber',
      foundedYear: '2018',
      serviceAreas: 'Jaipur & Udaipur',
      testimonials: [
        {
          authorName: 'Meera & Kabir',
          eventType: 'Wedding',
          rating: 5,
          text: 'Loved every frame from our haldi and reception!',
          published: true,
        },
      ],
      showFaq: true,
      faqs: [
        {
          question: 'When do we receive previews?',
          answer: 'Preview selects arrive promptly in your Client Portal.',
        },
      ],
    });
    assert.equal(parsedNew.success, true);
    if (parsedNew.success) {
      assert.equal(parsedNew.data.foundedYear, 2018);
      assert.equal(parsedNew.data.testimonials.length, 1);
      assert.equal(parsedNew.data.faqs.length, 1);
    }
    passed += 1;
  }

  console.log(`PASS: ${passed}/5 storefront Phase 2 test suites passed.`);
}

runTests();
