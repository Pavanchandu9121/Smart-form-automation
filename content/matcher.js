(() => {
  const DEFAULT_ALIAS_DICTIONARY = {
    name: ["name", "full name", "candidate name", "applicant name", "your name"],
    phone: ["phone", "mobile", "mobile number", "contact number", "telephone", "phone number"],
    email: ["email", "email address", "e-mail"],
    address: ["address", "home address", "mailing address", "street address"],
    school: ["school", "college", "university", "institute", "institution"],
    company: ["company", "employer", "organization", "organisation"],
    city: ["city", "town", "municipality"],
    state: ["state", "province", "region", "county"],
    country: ["country", "nation"],
    zip: ["zip", "postal code", "postcode", "pin code"],
    linkedin: ["linkedin", "linked in", "linkedin profile"],
    github: ["github", "git hub", "github profile"],
    portfolio: ["portfolio", "website", "personal site", "personal website"],
    website: ["website", "web site", "homepage", "url"]
  };

  function normalizeText(value) {
    return String(value == null ? "" : value)
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function tokenize(value) {
    return normalizeText(value)
      .split(" ")
      .filter(Boolean);
  }

  function getFieldKeywords(field) {
    const aliases = new Set();
    const name = normalizeText(field && field.name != null ? field.name : "");

    if (name) {
      aliases.add(name);
    }

    const fieldAliases = Array.isArray(field?.aliases) ? field.aliases : [];
    for (const alias of fieldAliases) {
      const normalizedAlias = normalizeText(alias);
      if (normalizedAlias) {
        aliases.add(normalizedAlias);
      }
    }

    const dictionaryAliases = DEFAULT_ALIAS_DICTIONARY[name] || [];
    for (const alias of dictionaryAliases) {
      const normalizedAlias = normalizeText(alias);
      if (normalizedAlias) {
        aliases.add(normalizedAlias);
      }
    }

    return Array.from(aliases);
  }

  function getSearchText(fieldMetadata) {
    return normalizeText([
      fieldMetadata.labelText,
      fieldMetadata.placeholder,
      fieldMetadata.name,
      fieldMetadata.id,
      fieldMetadata.ariaLabel,
      fieldMetadata.associatedText,
      fieldMetadata.title,
      fieldMetadata.autocomplete
    ]
      .filter(Boolean)
      .join(" "));
  }

  function phraseScore(searchText, keyword) {
    if (!searchText || !keyword) {
      return 0;
    }

    if (searchText === keyword) {
      return 1;
    }

    if (searchText.includes(keyword)) {
      return keyword.split(" ").length > 1 ? 0.96 : 0.92;
    }

    const keywordTokens = tokenize(keyword);
    if (keywordTokens.length === 0) {
      return 0;
    }

    const matchedTokens = keywordTokens.filter((token) => searchText.includes(token));
    if (matchedTokens.length === keywordTokens.length) {
      return keywordTokens.length > 1 ? 0.84 : 0.75;
    }

    if (matchedTokens.length > 0) {
      return Math.min(0.7, matchedTokens.length / keywordTokens.length);
    }

    return 0;
  }

  function scoreFieldMatch(fieldMetadata, profileField) {
    const searchText = getSearchText(fieldMetadata);
    const keywords = getFieldKeywords(profileField);
    const weightedSources = [
      { text: fieldMetadata.labelText, weight: 1 },
      { text: fieldMetadata.ariaLabel, weight: 0.95 },
      { text: fieldMetadata.name, weight: 0.92 },
      { text: fieldMetadata.id, weight: 0.9 },
      { text: fieldMetadata.placeholder, weight: 0.82 },
      { text: fieldMetadata.associatedText, weight: 0.75 },
      { text: fieldMetadata.title, weight: 0.72 },
      { text: fieldMetadata.autocomplete, weight: 0.68 }
    ];

    let bestScore = 0;
    let bestKeyword = "";

    for (const keyword of keywords) {
      for (const source of weightedSources) {
        const sourceScore = phraseScore(normalizeText(source.text), keyword) * source.weight;
        if (sourceScore > bestScore) {
          bestScore = sourceScore;
          bestKeyword = keyword;
        }
      }

      const overallScore = phraseScore(searchText, keyword) * 0.85;
      if (overallScore > bestScore) {
        bestScore = overallScore;
        bestKeyword = keyword;
      }
    }

    return {
      fieldId: profileField.id,
      fieldName: profileField.name,
      value: profileField.value,
      aliases: profileField.aliases || [],
      score: Number(bestScore.toFixed(3)),
      matchedKeyword: bestKeyword
    };
  }

  function matchFields(scannedFields, profileFields) {
    return scannedFields.map((fieldMetadata) => {
      const rankedMatches = profileFields
        .map((profileField) => scoreFieldMatch(fieldMetadata, profileField))
        .filter((match) => match.score >= 0.72)
        .sort((left, right) => right.score - left.score);

      return {
        fieldMetadata,
        bestMatch: rankedMatches[0] || null,
        rankedMatches
      };
    });
  }

  globalThis.SmartFormAutofillMatcher = {
    matchFields,
    scoreFieldMatch,
    phraseScore,
    normalizeText,
    getFieldKeywords,
    getSearchText
  };
})();
