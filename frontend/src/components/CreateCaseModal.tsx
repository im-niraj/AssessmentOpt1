import { useState, type FormEvent } from 'react';
import type {
  CreateOnboardingCaseInput,
  CustomerType,
  DeclaredRiskTier,
  EmploymentStatus,
  IdentityDocumentType,
  SupportingDocumentStatus,
} from '@onboarding/shared';

interface CreateCaseModalProps {
  onClose: () => void;
  onSubmit: (payload: CreateOnboardingCaseInput) => Promise<void>;
}

export function CreateCaseModal({ onClose, onSubmit }: CreateCaseModalProps) {
  const [firstName, setFirstName] = useState('Elena');
  const [lastName, setLastName] = useState('Rostova');
  const [dateOfBirth, setDateOfBirth] = useState('1991-09-12');
  const [email, setEmail] = useState('elena.rostova@example.com');
  const [phone, setPhone] = useState('+1-212-555-0188');
  const [nationality, setNationality] = useState('US');
  const [countryOfResidence, setCountryOfResidence] = useState('US');
  const [customerType, setCustomerType] = useState<CustomerType>('INDIVIDUAL');

  const [documentType, setDocumentType] = useState<IdentityDocumentType>('PASSPORT');
  const [documentNumber, setDocumentNumber] = useState('US882104511');
  const [issuingCountry, setIssuingCountry] = useState('US');
  const [issueDate, setIssueDate] = useState('2023-01-15');
  const [expiryDate, setExpiryDate] = useState('2033-01-14');
  const [fullNameOnDocument, setFullNameOnDocument] = useState('Elena Rostova');
  const [dateOfBirthOnDocument, setDateOfBirthOnDocument] = useState('1991-09-12');

  const [line1, setLine1] = useState('150 Mercer Street');
  const [city, setCity] = useState('New York');
  const [stateOrProvince, setStateOrProvince] = useState('NY');
  const [postalCode, setPostalCode] = useState('10012');
  const [country, setCountry] = useState('US');

  const [employmentStatus, setEmploymentStatus] = useState<EmploymentStatus>('EMPLOYED');
  const [occupation, setOccupation] = useState('Product Manager');
  const [employerOrCompanyName, setEmployerOrCompanyName] = useState('Apex Fintech Labs');
  const [industry, setIndustry] = useState('Financial Services');
  const [annualIncomeUsd, setAnnualIncomeUsd] = useState('160000');
  const [expectedMonthlyVolumeUsd, setExpectedMonthlyVolumeUsd] = useState('6500');
  const [sourceOfFunds, setSourceOfFunds] = useState('Salaried Employment Income');

  const [govIdStatus, setGovIdStatus] = useState<SupportingDocumentStatus>('PROVIDED');
  const [poaStatus, setPoaStatus] = useState<SupportingDocumentStatus>('PROVIDED');
  const [incomeStatus, setIncomeStatus] = useState<SupportingDocumentStatus>('PROVIDED');

  const [declaredRiskTier, setDeclaredRiskTier] = useState<DeclaredRiskTier>('LOW');
  const [pepStatus, setPepStatus] = useState(false);
  const [pepDetails, setPepDetails] = useState('');
  const [sanctionsHit, setSanctionsHit] = useState(false);
  const [adverseMediaHit, setAdverseMediaHit] = useState(false);
  const [highRiskJurisdiction, setHighRiskJurisdiction] = useState(false);
  const [cashIntensiveBusiness, setCashIntensiveBusiness] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const nowIso = new Date().toISOString();
      const payload: CreateOnboardingCaseInput = {
        customerProfile: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          dateOfBirth,
          email: email.trim(),
          phone: phone.trim(),
          nationality: nationality.trim(),
          countryOfResidence: countryOfResidence.trim(),
          customerType,
        },
        identityDetails: {
          documentType,
          documentNumber: documentNumber.trim(),
          issuingCountry: issuingCountry.trim(),
          issueDate,
          expiryDate,
          fullNameOnDocument: fullNameOnDocument.trim(),
          dateOfBirthOnDocument,
        },
        addressDetails: {
          line1: line1.trim(),
          city: city.trim(),
          stateOrProvince: stateOrProvince.trim() || undefined,
          postalCode: postalCode.trim(),
          country: country.trim(),
          proofOfAddressType: 'UTILITY_BILL',
        },
        employmentInfo: {
          employmentStatus,
          occupation: occupation.trim(),
          employerOrCompanyName: employerOrCompanyName.trim(),
          industry: industry.trim(),
          annualIncomeUsd: Number(annualIncomeUsd) || 0,
          expectedMonthlyVolumeUsd: Number(expectedMonthlyVolumeUsd) || 0,
          sourceOfFunds: sourceOfFunds.trim(),
        },
        supportingDocuments: [
          {
            id: `doc_id_${Date.now()}`,
            type: 'GOVERNMENT_ID',
            fileName: govIdStatus === 'MISSING' ? undefined : 'government_id.pdf',
            status: govIdStatus,
            uploadedAt: govIdStatus === 'MISSING' ? undefined : nowIso,
            extractedName: fullNameOnDocument.trim(),
            extractedDocumentNumber: documentNumber.trim(),
          },
          {
            id: `doc_poa_${Date.now()}`,
            type: 'PROOF_OF_ADDRESS',
            fileName: poaStatus === 'MISSING' ? undefined : 'utility_bill.pdf',
            status: poaStatus,
            uploadedAt: poaStatus === 'MISSING' ? undefined : nowIso,
          },
          {
            id: `doc_inc_${Date.now()}`,
            type: 'PROOF_OF_INCOME',
            fileName: incomeStatus === 'MISSING' ? undefined : 'income_statement.pdf',
            status: incomeStatus,
            uploadedAt: incomeStatus === 'MISSING' ? undefined : nowIso,
          },
        ],
        basicRiskIndicators: {
          pepStatus,
          pepDetails: pepStatus && pepDetails.trim() ? pepDetails.trim() : undefined,
          sanctionsHit,
          adverseMediaHit,
          highRiskJurisdiction,
          cashIntensiveBusiness,
          declaredRiskTier,
          watchlistsCheckedAt: nowIso,
        },
      };

      await onSubmit(payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create case');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Create Onboarding Case">
      <div className="modal-card">
        <div className="modal-header">
          <h3>Create New Onboarding Case</h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'contents' }}>
          <div className="modal-body">
            {error && (
              <div className="alert alert-error" style={{ marginBottom: '0.9rem' }}>
                {error}
              </div>
            )}

            <div className="fieldset-title">1. Customer Profile</div>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label">First Name</label>
                <input
                  className="input"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Last Name</label>
                <input
                  className="input"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Date of Birth (YYYY-MM-DD)</label>
                <input
                  className="input"
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Customer Type</label>
                <select
                  className="select"
                  value={customerType}
                  onChange={(e) => setCustomerType(e.target.value as CustomerType)}
                >
                  <option value="INDIVIDUAL">INDIVIDUAL</option>
                  <option value="BUSINESS">BUSINESS</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Email</label>
                <input
                  className="input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Phone</label>
                <input
                  className="input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Nationality</label>
                <input
                  className="input"
                  value={nationality}
                  onChange={(e) => setNationality(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Country of Residence</label>
                <input
                  className="input"
                  value={countryOfResidence}
                  onChange={(e) => setCountryOfResidence(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="fieldset-title">2. Identity Details</div>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label">Document Type</label>
                <select
                  className="select"
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value as IdentityDocumentType)}
                >
                  <option value="PASSPORT">PASSPORT</option>
                  <option value="NATIONAL_ID">NATIONAL_ID</option>
                  <option value="DRIVERS_LICENSE">DRIVERS_LICENSE</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Document Number</label>
                <input
                  className="input"
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Issuing Country</label>
                <input
                  className="input"
                  value={issuingCountry}
                  onChange={(e) => setIssuingCountry(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Full Name on Document</label>
                <input
                  className="input"
                  value={fullNameOnDocument}
                  onChange={(e) => setFullNameOnDocument(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Issue Date</label>
                <input
                  className="input"
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Expiry Date</label>
                <input
                  className="input"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">DOB on Document</label>
                <input
                  className="input"
                  type="date"
                  value={dateOfBirthOnDocument}
                  onChange={(e) => setDateOfBirthOnDocument(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="fieldset-title">3. Address Details</div>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label">Address Line 1</label>
                <input
                  className="input"
                  value={line1}
                  onChange={(e) => setLine1(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">City</label>
                <input
                  className="input"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">State / Province</label>
                <input
                  className="input"
                  value={stateOrProvince}
                  onChange={(e) => setStateOrProvince(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Postal Code</label>
                <input
                  className="input"
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Country</label>
                <input
                  className="input"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="fieldset-title">4. Employment / Company Info</div>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label">Employment Status</label>
                <select
                  className="select"
                  value={employmentStatus}
                  onChange={(e) => setEmploymentStatus(e.target.value as EmploymentStatus)}
                >
                  <option value="EMPLOYED">EMPLOYED</option>
                  <option value="SELF_EMPLOYED">SELF_EMPLOYED</option>
                  <option value="BUSINESS_OWNER">BUSINESS_OWNER</option>
                  <option value="STUDENT">STUDENT</option>
                  <option value="RETIRED">RETIRED</option>
                  <option value="UNEMPLOYED">UNEMPLOYED</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Occupation</label>
                <input
                  className="input"
                  value={occupation}
                  onChange={(e) => setOccupation(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Employer / Company Name</label>
                <input
                  className="input"
                  value={employerOrCompanyName}
                  onChange={(e) => setEmployerOrCompanyName(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Industry</label>
                <input
                  className="input"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Annual Income (USD)</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={annualIncomeUsd}
                  onChange={(e) => setAnnualIncomeUsd(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Expected Monthly Volume (USD)</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={expectedMonthlyVolumeUsd}
                  onChange={(e) => setExpectedMonthlyVolumeUsd(e.target.value)}
                  required
                />
              </div>
              <div className="form-field" style={{ gridColumn: '1 / -1' }}>
                <label className="form-label">Source of Funds</label>
                <input
                  className="input"
                  value={sourceOfFunds}
                  onChange={(e) => setSourceOfFunds(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="fieldset-title">5. Supporting Documents</div>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label">Government ID Status</label>
                <select
                  className="select"
                  value={govIdStatus}
                  onChange={(e) => setGovIdStatus(e.target.value as SupportingDocumentStatus)}
                >
                  <option value="PROVIDED">PROVIDED</option>
                  <option value="MISSING">MISSING</option>
                  <option value="EXPIRED">EXPIRED</option>
                  <option value="MISMATCH">MISMATCH</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Proof of Address Status</label>
                <select
                  className="select"
                  value={poaStatus}
                  onChange={(e) => setPoaStatus(e.target.value as SupportingDocumentStatus)}
                >
                  <option value="PROVIDED">PROVIDED</option>
                  <option value="MISSING">MISSING</option>
                  <option value="UNREADABLE">UNREADABLE</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Proof of Income Status</label>
                <select
                  className="select"
                  value={incomeStatus}
                  onChange={(e) => setIncomeStatus(e.target.value as SupportingDocumentStatus)}
                >
                  <option value="PROVIDED">PROVIDED</option>
                  <option value="MISSING">MISSING</option>
                  <option value="UNREADABLE">UNREADABLE</option>
                </select>
              </div>
            </div>

            <div className="fieldset-title">6. Basic Risk Indicators</div>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label">Declared Risk Tier</label>
                <select
                  className="select"
                  value={declaredRiskTier}
                  onChange={(e) => setDeclaredRiskTier(e.target.value as DeclaredRiskTier)}
                >
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                </select>
              </div>
              {pepStatus && (
                <div className="form-field">
                  <label className="form-label">PEP Details</label>
                  <input
                    className="input"
                    placeholder="e.g., Former Minister of Finance"
                    value={pepDetails}
                    onChange={(e) => setPepDetails(e.target.value)}
                  />
                </div>
              )}
            </div>
            <div className="checkbox-row">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={pepStatus}
                  onChange={(e) => setPepStatus(e.target.checked)}
                />
                PEP Status
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={sanctionsHit}
                  onChange={(e) => setSanctionsHit(e.target.checked)}
                />
                Sanctions Hit
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={adverseMediaHit}
                  onChange={(e) => setAdverseMediaHit(e.target.checked)}
                />
                Adverse Media Hit
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={highRiskJurisdiction}
                  onChange={(e) => setHighRiskJurisdiction(e.target.checked)}
                />
                High-Risk Jurisdiction
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={cashIntensiveBusiness}
                  onChange={(e) => setCashIntensiveBusiness(e.target.checked)}
                />
                Cash-Intensive Business
              </label>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Creating Case...' : 'Create Case'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
