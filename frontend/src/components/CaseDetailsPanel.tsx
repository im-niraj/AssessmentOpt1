import type { OnboardingCase, SupportingDocumentStatus } from '@onboarding/shared';

function getDocBadgeClass(status: SupportingDocumentStatus): string {
  switch (status) {
    case 'VERIFIED':
    case 'PROVIDED':
      return 'badge badge-success';
    case 'MISSING':
    case 'EXPIRED':
    case 'MISMATCH':
      return 'badge badge-danger';
    case 'UNREADABLE':
      return 'badge badge-warning';
  }
}

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US')}`;
}

interface CaseDetailsPanelProps {
  onboardingCase: OnboardingCase;
}

export function CaseDetailsPanel({ onboardingCase }: CaseDetailsPanelProps) {
  const {
    customerProfile,
    identityDetails,
    addressDetails,
    employmentInfo,
    supportingDocuments,
    basicRiskIndicators,
  } = onboardingCase;

  return (
    <div className="details-grid">
      {/* 1. Customer Profile */}
      <section className="detail-section">
        <h4>1. Customer Profile</h4>
        <div className="kv-list">
          <span className="kv-key">Full Name</span>
          <span className="kv-val">
            {customerProfile.firstName} {customerProfile.lastName}
          </span>
          <span className="kv-key">Customer Type</span>
          <span className="kv-val">{customerProfile.customerType}</span>
          <span className="kv-key">Date of Birth</span>
          <span className="kv-val">{customerProfile.dateOfBirth}</span>
          <span className="kv-key">Email</span>
          <span className="kv-val">{customerProfile.email}</span>
          <span className="kv-key">Phone</span>
          <span className="kv-val">{customerProfile.phone}</span>
          <span className="kv-key">Nationality</span>
          <span className="kv-val">{customerProfile.nationality}</span>
          <span className="kv-key">Residence</span>
          <span className="kv-val">{customerProfile.countryOfResidence}</span>
        </div>
      </section>

      {/* 2. Identity Details */}
      <section className="detail-section">
        <h4>2. Identity Details</h4>
        <div className="kv-list">
          <span className="kv-key">Document Type</span>
          <span className="kv-val">{identityDetails.documentType}</span>
          <span className="kv-key">Document #</span>
          <span className="kv-val">
            <code>{identityDetails.documentNumber}</code>
          </span>
          <span className="kv-key">Issuing Country</span>
          <span className="kv-val">{identityDetails.issuingCountry}</span>
          <span className="kv-key">Issue / Expiry</span>
          <span className="kv-val">
            {identityDetails.issueDate} &rarr; {identityDetails.expiryDate}
          </span>
          <span className="kv-key">Name on Document</span>
          <span className="kv-val">{identityDetails.fullNameOnDocument}</span>
          <span className="kv-key">DOB on Document</span>
          <span className="kv-val">{identityDetails.dateOfBirthOnDocument}</span>
          {identityDetails.taxId && (
            <>
              <span className="kv-key">Tax ID</span>
              <span className="kv-val">{identityDetails.taxId}</span>
            </>
          )}
        </div>
      </section>

      {/* 3. Address Details */}
      <section className="detail-section">
        <h4>3. Address Details</h4>
        <div className="kv-list">
          <span className="kv-key">Street Address</span>
          <span className="kv-val">
            {addressDetails.line1}
            {addressDetails.line2 ? `, ${addressDetails.line2}` : ''}
          </span>
          <span className="kv-key">City / State</span>
          <span className="kv-val">
            {addressDetails.city}
            {addressDetails.stateOrProvince ? `, ${addressDetails.stateOrProvince}` : ''}
          </span>
          <span className="kv-key">Postal Code</span>
          <span className="kv-val">{addressDetails.postalCode}</span>
          <span className="kv-key">Country</span>
          <span className="kv-val">{addressDetails.country}</span>
          {addressDetails.residencySince && (
            <>
              <span className="kv-key">Residency Since</span>
              <span className="kv-val">{addressDetails.residencySince}</span>
            </>
          )}
          {addressDetails.proofOfAddressType && (
            <>
              <span className="kv-key">Proof Type</span>
              <span className="kv-val">{addressDetails.proofOfAddressType}</span>
            </>
          )}
        </div>
      </section>

      {/* 4. Employment / Company Info */}
      <section className="detail-section">
        <h4>4. Employment / Company Info</h4>
        <div className="kv-list">
          <span className="kv-key">Status</span>
          <span className="kv-val">{employmentInfo.employmentStatus}</span>
          <span className="kv-key">Occupation</span>
          <span className="kv-val">{employmentInfo.occupation}</span>
          <span className="kv-key">Employer / Company</span>
          <span className="kv-val">{employmentInfo.employerOrCompanyName}</span>
          <span className="kv-key">Industry</span>
          <span className="kv-val">{employmentInfo.industry}</span>
          {employmentInfo.companyRegistrationNumber && (
            <>
              <span className="kv-key">Company Reg #</span>
              <span className="kv-val">
                <code>{employmentInfo.companyRegistrationNumber}</code>
              </span>
            </>
          )}
          <span className="kv-key">Annual Income</span>
          <span className="kv-val">{formatUsd(employmentInfo.annualIncomeUsd)}</span>
          <span className="kv-key">Expected Monthly Vol</span>
          <span className="kv-val">{formatUsd(employmentInfo.expectedMonthlyVolumeUsd)}</span>
          <span className="kv-key">Source of Funds</span>
          <span className="kv-val">{employmentInfo.sourceOfFunds}</span>
        </div>
      </section>

      {/* 5. Supporting Documents */}
      <section className="detail-section full-width">
        <h4>5. Supporting Documents ({supportingDocuments.length})</h4>
        <table className="docs-table">
          <thead>
            <tr>
              <th>Type</th>
              <th>Status</th>
              <th>File</th>
              <th>OCR / Extracted Fields</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {supportingDocuments.map((doc) => (
              <tr key={doc.id}>
                <td>
                  <strong>{doc.type}</strong>
                </td>
                <td>
                  <span className={getDocBadgeClass(doc.status)}>{doc.status}</span>
                </td>
                <td>{doc.fileName ? <code>{doc.fileName}</code> : <em>Not uploaded</em>}</td>
                <td>
                  {doc.extractedName || doc.extractedDocumentNumber ? (
                    <>
                      {doc.extractedName && <div>Name: {doc.extractedName}</div>}
                      {doc.extractedDocumentNumber && (
                        <div>
                          Doc #: <code>{doc.extractedDocumentNumber}</code>
                        </div>
                      )}
                    </>
                  ) : (
                    <span style={{ color: '#94a3b8' }}>—</span>
                  )}
                </td>
                <td>{doc.notes ?? <span style={{ color: '#94a3b8' }}>—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* 6. Basic Risk Indicators */}
      <section className="detail-section full-width">
        <h4>
          6. Basic Risk Indicators{' '}
          <span
            className={`badge ${
              basicRiskIndicators.declaredRiskTier === 'HIGH'
                ? 'badge-danger'
                : basicRiskIndicators.declaredRiskTier === 'MEDIUM'
                  ? 'badge-warning'
                  : 'badge-success'
            }`}
            style={{ marginLeft: '0.5rem' }}
          >
            Declared Tier: {basicRiskIndicators.declaredRiskTier}
          </span>
        </h4>
        <div className="risk-flags-grid">
          <div className={`risk-flag-pill ${basicRiskIndicators.pepStatus ? 'triggered' : ''}`}>
            <span>PEP Status</span>
            <strong>{basicRiskIndicators.pepStatus ? 'YES' : 'No'}</strong>
          </div>
          <div className={`risk-flag-pill ${basicRiskIndicators.sanctionsHit ? 'triggered' : ''}`}>
            <span>Sanctions Hit</span>
            <strong>{basicRiskIndicators.sanctionsHit ? 'YES' : 'No'}</strong>
          </div>
          <div
            className={`risk-flag-pill ${basicRiskIndicators.adverseMediaHit ? 'triggered' : ''}`}
          >
            <span>Adverse Media</span>
            <strong>{basicRiskIndicators.adverseMediaHit ? 'YES' : 'No'}</strong>
          </div>
          <div
            className={`risk-flag-pill ${basicRiskIndicators.highRiskJurisdiction ? 'triggered' : ''}`}
          >
            <span>High-Risk Jurisdiction</span>
            <strong>{basicRiskIndicators.highRiskJurisdiction ? 'YES' : 'No'}</strong>
          </div>
          <div
            className={`risk-flag-pill ${basicRiskIndicators.cashIntensiveBusiness ? 'triggered' : ''}`}
          >
            <span>Cash-Intensive</span>
            <strong>{basicRiskIndicators.cashIntensiveBusiness ? 'YES' : 'No'}</strong>
          </div>
        </div>
        {basicRiskIndicators.pepDetails && (
          <p className="alert alert-error" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
            <strong>PEP Details:</strong> {basicRiskIndicators.pepDetails}
          </p>
        )}
      </section>
    </div>
  );
}
