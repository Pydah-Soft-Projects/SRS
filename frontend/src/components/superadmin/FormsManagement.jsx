import React, { useState, useEffect, useCallback } from 'react';
import { Container, Row, Col, Card, Table, Button, Modal, Form, Badge, Spinner, Tabs, Tab } from 'react-bootstrap';
import { FaEdit, FaQrcode, FaCopy, FaClone, FaPowerOff, FaTrashAlt } from 'react-icons/fa';
import api from '../../services/api';
import SkeletonLoader from '../SkeletonLoader';
import { useAuth } from '../../contexts/AuthContext';
import ToastNotificationContainer from '../ToastNotificationContainer';

// Permanent campuses that might have been renamed in the database
const PERMANENT_CAMPUSES = ['Btech', 'Degree', 'Pharmacy', 'Diploma'];

const FormsManagement = () => {
  const { hasWritePermission } = useAuth();
  const canWrite = hasWritePermission('forms.manage');
  
  const [forms, setForms] = useState([]);
  const [teachingForms, setTeachingForms] = useState([]);
  const [nonTeachingForms, setNonTeachingForms] = useState([]);
  const [feedbackForms, setFeedbackForms] = useState([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const [selectedForm, setSelectedForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState({ type: '', message: '' });
  const [activeTab, setActiveTab] = useState('teaching');
  const [editingForm, setEditingForm] = useState(null);

  // Form creation state
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    formType: 'candidate_profile',
    formCategory: 'teaching', // 'teaching' or 'non_teaching'
    campus: '',
    position: '',
    department: '',
    closingDate: '',
    vacancies: 1,
    requirements: {
      experience: { min: 0, max: 0, preferred: '' },
      skills: [],
      qualifications: [],
      responsibilities: []
    },
    formFields: []
  });

  const [departments, setDepartments] = useState([]);
  const [departmentsLoading, setDepartmentsLoading] = useState(false);
  const [courses, setCourses] = useState([]);
  const [sdmsColleges, setSdmsColleges] = useState([]);
  const [sdmsCourses, setSdmsCourses] = useState([]);

  useEffect(() => {
      fetchForms();
      fetchCourses();
      fetchSdmsOptions();
    }, []);

  useEffect(() => {
    // Auto-load template when category changes (only if not editing and formFields is empty)
    if (formData.formCategory && !editingForm && formData.formFields.length === 0) {
      if (formData.formCategory === 'teaching') {
        loadTeachingTemplate();
      } else if (formData.formCategory === 'non_teaching') {
        loadNonTeachingTemplate();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.formCategory]);

  // Get the actual campus name from database (handles renamed campuses)
  const getActualCampusName = useCallback((campusValue) => {
    if (!campusValue || !courses.length) return campusValue;
    
    // Get all unique campus names from database
    const actualCampusNames = [...new Set(courses.map(c => c.campus))];
    
    // First try exact match
    if (actualCampusNames.includes(campusValue)) {
      return campusValue;
    }
    
    // Try case-insensitive match
    const caseInsensitiveMatch = actualCampusNames.find(actual => 
      actual.toLowerCase() === campusValue.toLowerCase()
    );
    if (caseInsensitiveMatch) return caseInsensitiveMatch;
    
    // If it's a permanent campus and we have courses, try to find the matching actual campus
    // by checking which actual campus has the most courses (likely the renamed one)
    if (PERMANENT_CAMPUSES.includes(campusValue)) {
      // Count courses per actual campus
      const campusCounts = actualCampusNames.map(actualName => ({
        name: actualName,
        count: courses.filter(c => c.campus === actualName && c.isActive).length
      }));
      
      // Sort by count descending and return the one with most courses
      // This assumes the renamed campus will have departments/courses
      const sortedByCount = campusCounts.sort((a, b) => b.count - a.count);
      if (sortedByCount.length > 0 && sortedByCount[0].count > 0) {
        return sortedByCount[0].name;
      }
    }
    
    // If no match found, return the original value
    return campusValue;
  }, [courses]);

  const fetchCourses = async () => {
    try {
      const response = await api.get('/courses');
      setCourses(response.data.courses || []);
    } catch (error) {
      console.error('Error fetching courses:', error);
      setCourses([]);
    }
  };

  const fetchSdmsOptions = async () => {
    try {
      const response = await api.get('/courses/sdms');
      setSdmsColleges(response.data.colleges || []);
      setSdmsCourses(response.data.courses || []);
    } catch (error) {
      console.error('Error fetching SDMS options:', error);
    }
  };

  const fetchDepartments = useCallback(async (campus) => {
    if (!campus) {
      setDepartments([]);
      setDepartmentsLoading(false);
      return;
    }
    
    setDepartmentsLoading(true);
    try {
      // Get the actual campus name from database (handles renamed campuses)
      const actualCampusName = getActualCampusName(campus);
      
      // First, try to get departments from local courses data (handles renamed campuses automatically)
      if (courses.length > 0) {
        // Try with the mapped actual campus name first
        let campusCourses = courses.filter(c => 
          c.campus === actualCampusName && c.isActive
        );
        let uniqueDepartments = [...new Set(campusCourses.map(c => c.department).filter(Boolean))];
        
        // If no departments found and the actual name is different from original, try original too
        if (uniqueDepartments.length === 0 && actualCampusName !== campus) {
          campusCourses = courses.filter(c => 
            c.campus === campus && c.isActive
          );
          uniqueDepartments = [...new Set(campusCourses.map(c => c.department).filter(Boolean))];
        }
        
        // If still no departments, try all actual campus names to find one with departments
        // This handles cases where campus was renamed and mapping didn't work
        if (uniqueDepartments.length === 0 && PERMANENT_CAMPUSES.includes(campus)) {
          const actualCampusNames = [...new Set(courses.map(c => c.campus))];
          for (const actualName of actualCampusNames) {
            const testCourses = courses.filter(c => c.campus === actualName && c.isActive);
            if (testCourses.length > 0) {
              const testDepartments = [...new Set(testCourses.map(c => c.department).filter(Boolean))];
              if (testDepartments.length > 0) {
                uniqueDepartments = testDepartments;
                break;
              }
            }
          }
        }
        
        if (uniqueDepartments.length > 0) {
          setDepartments(uniqueDepartments.sort());
          setDepartmentsLoading(false);
          return;
        }
      }
      
      // Fallback to API call if local data doesn't have departments
      // Try with actual campus name first
      try {
        const response = await api.get(`/courses/departments/${encodeURIComponent(actualCampusName)}`);
        if (response.data.departments && response.data.departments.length > 0) {
          setDepartments(response.data.departments);
          setDepartmentsLoading(false);
          return;
        }
      } catch (apiError) {
        console.log('API call with actual campus name failed, trying original:', apiError);
      }
      
      // If actual name didn't work and it's different, try original campus name
      if (actualCampusName !== campus) {
        try {
          const response = await api.get(`/courses/departments/${encodeURIComponent(campus)}`);
          setDepartments(response.data.departments || []);
        } catch (error) {
          console.error('Error fetching departments:', error);
          setDepartments([]);
        }
      } else {
        setDepartments([]);
      }
    } catch (error) {
      console.error('Error fetching departments:', error);
      setDepartments([]);
    } finally {
      setDepartmentsLoading(false);
    }
  }, [courses, getActualCampusName]);
  
  const sdmsBranches = React.useMemo(() => {
    const names = [];
    sdmsCourses.forEach((course) => {
      (course.branches || []).forEach((branch) => {
        if (branch?.isActive !== false && branch?.name) {
          names.push(branch.name);
        }
      });
    });
    return [...new Set(names)].sort();
  }, [sdmsCourses]);

  const availableDepartments = React.useMemo(() => {
    return [...new Set([...(departments || []), ...sdmsBranches])].sort();
  }, [departments, sdmsBranches]);

  useEffect(() => {
    // Only fetch departments for teaching forms
    if (formData.campus && formData.formCategory === 'teaching') {
      fetchDepartments(formData.campus);
    } else {
      setDepartments([]);
      setDepartmentsLoading(false);
    }
  }, [formData.campus, formData.formCategory, courses, fetchDepartments]);
  
    const fetchForms = async () => {
      try {
        const [allFormsResponse, teachingFormsResponse, nonTeachingFormsResponse, feedbackFormsResponse] = await Promise.all([
          api.get('/forms'),
          api.get('/forms/category/teaching'),
          api.get('/forms/category/non_teaching'),
          api.get('/forms/type/feedback_form')
        ]);
        
        setForms(allFormsResponse.data.forms);
        setTeachingForms(teachingFormsResponse.data.forms);
        setNonTeachingForms(nonTeachingFormsResponse.data.forms);
        setFeedbackForms(feedbackFormsResponse.data.forms);
      } catch (error) {
        setToast({ type: 'danger', message: 'Failed to fetch forms' });
        console.error('Forms fetch error:', error);
      } finally {
        setLoading(false);
      }
    };
  
    const handleCreateForm = async (e) => {
      e.preventDefault();
      setSubmitting(true);

      try {
        // Validate required fields for candidate_profile forms
        if (formData.formType === 'candidate_profile') {
          if (!formData.formFields || formData.formFields.length === 0) {
            setToast({ type: 'danger', message: 'Add form fields or load the teaching/non-teaching template before saving' });
            setSubmitting(false);
            return;
          }
          if (!formData.campus || !formData.campus.trim()) {
            setToast({ type: 'danger', message: 'Campus is required for candidate profile forms' });
            setSubmitting(false);
            return;
          }
          // Department is only required for teaching forms, not for non-teaching
          if (formData.formCategory === 'teaching' && (!formData.department || !formData.department.trim())) {
            setToast({ type: 'danger', message: 'Department is required for teaching forms' });
            setSubmitting(false);
            return;
          }
          if (!formData.position || !formData.position.trim()) {
            setToast({ type: 'danger', message: 'Position is required for candidate profile forms' });
            setSubmitting(false);
            return;
          }
        }

        // Build form submission data
        const formSubmissionData = {
          title: formData.title,
          description: formData.description,
          formType: formData.formType,
          formFields: formData.formFields,
          requirements: formData.requirements
        };

        // Only include position, campus, department, closingDate, vacancies, and formCategory for candidate profile forms
        if (formData.formType === 'candidate_profile') {
          formSubmissionData.position = formData.position.trim();
          formSubmissionData.campus = formData.campus.trim();
          // Department is only required for teaching forms
          if (formData.formCategory === 'teaching' && formData.department) {
            formSubmissionData.department = formData.department.trim();
          } else if (formData.formCategory === 'non_teaching') {
            // For non-teaching, department is optional - set to empty string or omit
            formSubmissionData.department = formData.department?.trim() || '';
          }
          formSubmissionData.formCategory = formData.formCategory;
          if (formData.closingDate) {
            formSubmissionData.closingDate = formData.closingDate;
          }
          formSubmissionData.vacancies = formData.vacancies;
        }

        // Debug log to verify campus is included
        console.log('📤 [FORM SUBMISSION] Submitting form data:', {
          title: formSubmissionData.title,
          formType: formSubmissionData.formType,
          campus: formSubmissionData.campus,
          department: formSubmissionData.department,
          position: formSubmissionData.position,
          formCategory: formSubmissionData.formCategory
        });

        if (editingForm) {
          // Update existing form
          await api.put(`/forms/${editingForm._id}`, formSubmissionData);
          setToast({ type: 'success', message: 'Form updated successfully!' });
        } else {
          // Create new form
          await api.post('/forms', formSubmissionData);
          setToast({ type: 'success', message: 'Form created successfully!' });
        }

        setShowCreateModal(false);
        setEditingForm(null);
        resetFormData();
        fetchForms();
      } catch (error) {
        const errorMessage = error.response?.data?.message || error.message || (editingForm ? 'Failed to update form' : 'Failed to create form');
        setToast({ type: 'danger', message: errorMessage });
        console.error('Form creation/update error:', error);
        console.error('Error details:', error.response?.data);
      } finally {
        setSubmitting(false);
      }
    };

    const handleEditForm = async (form) => {
      try {
        // Fetch full form details
        const response = await api.get(`/forms/${form._id}`);
        const fullForm = response.data.form;

        // Populate form data with existing form values
        const closingDateValue = fullForm.closingDate 
          ? new Date(fullForm.closingDate).toISOString().split('T')[0]
          : '';
        const existingFields = fullForm.formFields || [];
        const formCategory = fullForm.formCategory || 'teaching';

        setFormData({
          title: fullForm.title || '',
          description: fullForm.description || '',
          formType: fullForm.formType || 'candidate_profile',
          formCategory,
          campus: fullForm.campus || '',
          position: fullForm.position || '',
          department: fullForm.department || '',
          closingDate: closingDateValue,
          vacancies: fullForm.vacancies || 1,
          requirements: fullForm.requirements || {
            experience: { min: 0, max: 0, preferred: '' },
            skills: [],
            qualifications: [],
            responsibilities: []
          },
          formFields: existingFields
        });

        setEditingForm(fullForm);
        setShowCreateModal(true);

        if (fullForm.formType === 'candidate_profile' && existingFields.length === 0) {
          if (formCategory === 'non_teaching') {
            loadNonTeachingTemplate();
          } else {
            loadTeachingTemplate();
          }
          setToast({
            type: 'info',
            message: 'This form had no fields. The standard template was loaded — review and save to apply.'
          });
        }
      } catch (error) {
        setToast({ type: 'danger', message: 'Failed to load form for editing' });
        console.error('Error loading form:', error);
      }
    };

    const handleDuplicateForm = async (form) => {
      try {
        const response = await api.get(`/forms/${form._id}`);
        const fullForm = response.data.form;

        const closingDateValue = fullForm.closingDate
          ? new Date(fullForm.closingDate).toISOString().split('T')[0]
          : '';
        const existingFields = fullForm.formFields || [];
        const formCategory = fullForm.formCategory || 'teaching';

        setFormData({
          title: fullForm.title ? `${fullForm.title} (Copy)` : '',
          description: fullForm.description || '',
          formType: fullForm.formType || 'candidate_profile',
          formCategory,
          campus: fullForm.campus || '',
          position: fullForm.position || '',
          department: fullForm.department || '',
          closingDate: closingDateValue,
          vacancies: fullForm.vacancies || 1,
          requirements: fullForm.requirements || {
            experience: { min: 0, max: 0, preferred: '' },
            skills: [],
            qualifications: [],
            responsibilities: []
          },
          formFields: existingFields
        });

        setEditingForm(null);
        setShowCreateModal(true);
      } catch (error) {
        setToast({ type: 'danger', message: 'Failed to duplicate job form' });
        console.error('Error duplicating form:', error);
      }
    };
  
    const resetFormData = () => {
      setFormData({
        title: '',
        description: '',
        formType: 'candidate_profile',
        formCategory: 'teaching',
        campus: '',
        position: '',
        department: '',
        closingDate: '',
        vacancies: 1,
        requirements: {
          experience: { min: 0, max: 0, preferred: '' },
          skills: [],
          qualifications: [],
          responsibilities: []
        },
        formFields: []
      });
    };

    // Load default template for Teaching form
    const loadTeachingTemplate = () => {
      setFormData(prev => ({
        ...prev,
        formCategory: 'teaching',
        title: prev.title || 'Teaching Staff Registration Form',
        description: prev.description || 'Registration form for teaching positions',
        formFields: [
          // Application Details - Designation at top
          { fieldName: 'designation', fieldType: 'select', required: true, options: ['Assistant Professor', 'Associate Professor', 'Professor'] },
          
          // Basic Information
          { fieldName: 'gender', fieldType: 'radio', required: true, options: ['Male', 'Female', 'Other'] },
          { fieldName: 'dateOfBirth', fieldType: 'date', required: true },
          { fieldName: 'mobileNumber', fieldType: 'text', required: true, placeholder: '10-digit mobile number' },
          { fieldName: 'address', fieldType: 'textarea', required: true, placeholder: 'Full postal address' },
          { fieldName: 'aadhaarNumber', fieldType: 'text', required: true, placeholder: 'Aadhaar Number' },
          { fieldName: 'religion', fieldType: 'text', required: true, placeholder: 'Religion' },
          { fieldName: 'caste', fieldType: 'text', required: true, placeholder: 'Caste' },
          { fieldName: 'ratifiedByUniversity', fieldType: 'radio', required: true, options: ['Yes', 'No'] },
          { fieldName: 'nbaNccExperience', fieldType: 'radio', required: true, options: ['Yes', 'No'] },
          { fieldName: 'nssExperience', fieldType: 'radio', required: true, options: ['Yes', 'No'] },
          
          // Academic Qualifications (multiple entries allowed)
          { fieldName: 'education', fieldType: 'textarea', required: true, placeholder: 'Education Details (can add multiple entries)' },
          
          // Experience Details (multiple entries allowed)
          { fieldName: 'experience', fieldType: 'textarea', required: true, placeholder: 'Experience Details (can add multiple entries)' },
          { fieldName: 'totalExperienceYears', fieldType: 'select', required: true, options: ['0-1 years', '1-3 years', '3-5 years', '5-10 years', '10+ years'] },
          { fieldName: 'teachingExperience', fieldType: 'select', required: true, options: ['0-1 years', '1-3 years', '3-5 years', '5-10 years', '10+ years'] },
          { fieldName: 'salaryInCTC', fieldType: 'number', required: false, placeholder: 'Salary in CTC (if has experience)' },
          
          // Salary Details
          { fieldName: 'currentSalary', fieldType: 'number', required: false, placeholder: 'Current Salary' },
          { fieldName: 'expectedSalary', fieldType: 'number', required: false, placeholder: 'Expected Salary' },
          
          // Documents Upload
          { fieldName: 'resume', fieldType: 'file', required: true },
          { fieldName: 'passportPhoto', fieldType: 'file', required: true },
          { fieldName: 'certificates', fieldType: 'file_multiple', required: false },
          
          // Declaration
          { fieldName: 'declarationAgreed', fieldType: 'checkbox', required: true, options: ['I hereby declare that all information provided is true.'] }
        ]
      }));
    };

    // Load default template for Non-Teaching form
    const loadNonTeachingTemplate = () => {
      setFormData(prev => ({
        ...prev,
        formCategory: 'non_teaching',
        title: prev.title || 'Non-Teaching Staff Registration Form',
        description: prev.description || 'Registration form for non-teaching positions',
        formFields: [
          // Application Details
          { fieldName: 'designation', fieldType: 'select', required: true, options: ['Clerk', 'Accountant', 'Librarian', 'Administrative Assistant', 'IT Support', 'Other'] },
          
          // Basic Information
          { fieldName: 'gender', fieldType: 'radio', required: true, options: ['Male', 'Female', 'Other'] },
          { fieldName: 'dateOfBirth', fieldType: 'date', required: true },
          { fieldName: 'mobileNumber', fieldType: 'text', required: true, placeholder: '10-digit mobile number' },
          { fieldName: 'address', fieldType: 'textarea', required: true, placeholder: 'Full postal address' },
          { fieldName: 'aadhaarNumber', fieldType: 'text', required: true, placeholder: 'Aadhaar Number' },
          { fieldName: 'religion', fieldType: 'text', required: true, placeholder: 'Religion' },
          { fieldName: 'caste', fieldType: 'text', required: true, placeholder: 'Caste' },
          { fieldName: 'ratifiedByUniversity', fieldType: 'radio', required: true, options: ['Yes', 'No'] },
          { fieldName: 'nbaNccExperience', fieldType: 'radio', required: true, options: ['Yes', 'No'] },
          { fieldName: 'nssExperience', fieldType: 'radio', required: true, options: ['Yes', 'No'] },
          
          // Academic Qualifications (multiple entries allowed)
          { fieldName: 'education', fieldType: 'textarea', required: true, placeholder: 'Education Details (can add multiple entries)' },
          
          // Experience Details (multiple entries allowed)
          { fieldName: 'experience', fieldType: 'textarea', required: true, placeholder: 'Experience Details (can add multiple entries)' },
          { fieldName: 'totalExperienceYears', fieldType: 'select', required: true, options: ['0-1 years', '1-3 years', '3-5 years', '5-10 years', '10+ years'] },
          { fieldName: 'salaryInCTC', fieldType: 'number', required: false, placeholder: 'Salary in CTC (if has experience)' },
          
          // Salary Details
          { fieldName: 'currentSalary', fieldType: 'number', required: false, placeholder: 'Current Salary' },
          { fieldName: 'expectedSalary', fieldType: 'number', required: false, placeholder: 'Expected Salary' },
          
          // Documents Upload
          { fieldName: 'resume', fieldType: 'file', required: true },
          { fieldName: 'passportPhoto', fieldType: 'file', required: true },
          { fieldName: 'certificates', fieldType: 'file_multiple', required: false },
          
          // Declaration
          { fieldName: 'declarationAgreed', fieldType: 'checkbox', required: true, options: ['I hereby declare that all information provided is true.'] }
        ]
      }));
    };
  
    const handleDeleteForm = async (formId) => {
      if (window.confirm('Are you sure you want to delete this form? This action cannot be undone.')) {
        try {
          await api.delete(`/forms/${formId}`);
          setToast({ type: 'success', message: 'Form deleted successfully!' });
          fetchForms();
        } catch (error) {
          setToast({ type: 'danger', message: error.response?.data?.message || 'Failed to delete form' });
        }
      }
    };

    const handleToggleStatus = async (formId, currentStatus) => {
      try {
        await api.put(`/forms/${formId}`, { isActive: !currentStatus });
        setToast({ type: 'success', message: `Form ${!currentStatus ? 'activated' : 'deactivated'} successfully!` });
        fetchForms();
      } catch (error) {
        setToast({ type: 'danger', message: error.response?.data?.message || 'Failed to update form status' });
      }
    };

    const handleDirectClosingDateChange = async (formId, newClosingDate) => {
      if (!newClosingDate) return;
      try {
        await api.patch(`/forms/${formId}/closing-date`, { closingDate: newClosingDate });
        setToast({ type: 'success', message: 'Closing date updated successfully!' });
        fetchForms();
      } catch (error) {
        setToast({ type: 'danger', message: error.response?.data?.message || 'Failed to update closing date' });
      }
    };
  
    const handleShowQRCode = async (form) => {
      try {
        const response = await api.get(`/forms/${form._id}/qr-code`);
        setSelectedForm(response.data.form);
        setShowQRModal(true);
      } catch (error) {
        setToast({ type: 'danger', message: 'Failed to fetch QR code' });
      }
    };

    const handleRegenerateQR = async (formId) => {
      try {
        await api.post(`/forms/${formId}/qr-code`);
        setToast({ type: 'success', message: 'QR code regenerated successfully!' });
        const response = await api.get(`/forms/${formId}/qr-code`);
        setSelectedForm(response.data.form);
      } catch (error) {
        setToast({ type: 'danger', message: 'Failed to regenerate QR code' });
      }
    };

    const copyToClipboard = (text) => {
      navigator.clipboard.writeText(text);
      setToast({ type: 'success', message: 'Link copied to clipboard!' });
    };

  const addFormField = () => {
      setFormData(prev => ({
        ...prev,
        formFields: [...prev.formFields, {
          fieldName: '',
          fieldType: 'text',
          required: false,
          options: [],
          placeholder: ''
        }]
      }));
    };
  
    const updateFormField = (index, field, value) => {
      setFormData(prev => ({
        ...prev,
        formFields: prev.formFields.map((item, i) =>
          i === index ? { ...item, [field]: value } : item
        )
      }));
    };
  
    const removeFormField = (index) => {
      setFormData(prev => ({
        ...prev,
        formFields: prev.formFields.filter((_, i) => i !== index)
      }));
    };
  
    const getFormTypeBadge = (formType) => {
      const badgeConfig = {
        'candidate_profile': { variant: 'primary', text: 'Candidate Profile' },
        'feedback_form': { variant: 'info', text: 'Feedback Form' }
      };
      const config = badgeConfig[formType] || { variant: 'secondary', text: formType };
      return <Badge bg={config.variant} style={{ fontSize: '0.72rem', padding: '0.28rem 0.45rem', fontWeight: 600 }}>{config.text}</Badge>;
    };
  
    const getStatusBadge = (isActive) => {
      return <Badge bg={isActive ? 'success' : 'secondary'} style={{ fontSize: '0.72rem', padding: '0.28rem 0.5rem', fontWeight: 600 }}>{isActive ? 'Active' : 'Inactive'}</Badge>;
    };
  
    const getCurrentForms = () => {
      switch (activeTab) {
        case 'teaching':
          return teachingForms;
        case 'non_teaching':
          return nonTeachingForms;
        case 'feedback':
          return feedbackForms;
        default:
          return forms;
      }
    };

    const getFormCategoryBadge = (form) => {
      if (form.formCategory) {
        const category = form.formCategory === 'teaching' ? 'Teaching' : 'Non-Teaching';
        const variant = form.formCategory === 'teaching' ? 'primary' : 'secondary';
        return <Badge bg={variant} className="me-1" style={{ fontSize: '0.72rem', padding: '0.28rem 0.45rem', fontWeight: 600 }}>{category}</Badge>;
      }
      return null;
    };

  return (
    <Container fluid className="super-admin-fluid">
      <Row className="mb-4">
        <Col>
          <div className="d-flex justify-content-between align-items-center">
            <div>
              <h2>Job Creation & Management</h2>
              <p>Step 1: Create recruitment forms and generate submission links for candidates.</p>
            </div>
            {canWrite && (
              <Button
                variant="primary"
                onClick={() => {
                  const nextFormType = activeTab === 'feedback' ? 'feedback_form' : 'candidate_profile';
                  const nextFormCategory = activeTab === 'non_teaching' ? 'non_teaching' : 'teaching';
                  setEditingForm(null);
                  setFormData({
                    title: '',
                    description: '',
                    formType: nextFormType,
                    formCategory: nextFormCategory,
                    campus: '',
                    position: '',
                    department: '',
                    closingDate: '',
                    vacancies: 1,
                    requirements: {
                      experience: { min: 0, max: 0, preferred: '' },
                      skills: [],
                      qualifications: [],
                      responsibilities: []
                    },
                    formFields: []
                  });
                  setShowCreateModal(true);
                }}
              >
                Create New Job
              </Button>
            )}
          </div>
        </Col>
      </Row>

      <Row>
        <Col>
          <Card style={{ border: '1px solid var(--border)', borderRadius: '10px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
            <Card.Header style={{ background: 'var(--primary-light)', borderBottom: '1px solid var(--border)', padding: '0.75rem 1.25rem' }}>
              <Tabs activeKey={activeTab} onSelect={setActiveTab} className="mb-0">
                <Tab eventKey="teaching" title="Teaching Forms" />
                <Tab eventKey="non_teaching" title="Non-Teaching Forms" />
                <Tab eventKey="feedback" title="Feedback Forms" />
                <Tab eventKey="all" title="All Forms" />
              </Tabs>
            </Card.Header>
            <Card.Body style={{ padding: '0.75rem' }}>
              {loading ? (
                <SkeletonLoader loading={true} variant="table" rows={6} columns="1.5fr 1.4fr 1fr 0.9fr 0.8fr 0.9fr 0.9fr 1.2fr" />
              ) : (
                <div style={{ width: '100%', overflowX: 'auto' }}>
                  <Table striped hover size="sm" style={{ marginBottom: 0, width: '100%', verticalAlign: 'middle', borderCollapse: 'collapse' }}>
                    <thead style={{ background: 'var(--primary-light)', borderBottom: '2px solid var(--border)' }}>
                      <tr>
                        <th style={{ width: '21%', color: 'var(--primary-hover)', fontWeight: '700', fontSize: '0.75rem', letterSpacing: '0.04em', textTransform: 'uppercase', padding: '0.65rem 0.6rem' }}>Title</th>
                        <th style={{ width: '18%', color: 'var(--primary-hover)', fontWeight: '700', fontSize: '0.75rem', letterSpacing: '0.04em', textTransform: 'uppercase', padding: '0.65rem 0.6rem' }}>Position/Department</th>
                        <th style={{ width: '16%', color: 'var(--primary-hover)', fontWeight: '700', fontSize: '0.75rem', letterSpacing: '0.04em', textTransform: 'uppercase', padding: '0.65rem 0.6rem' }}>Type</th>
                        <th style={{ width: '8%', textAlign: 'center', color: 'var(--primary-hover)', fontWeight: '700', fontSize: '0.75rem', letterSpacing: '0.04em', textTransform: 'uppercase', padding: '0.65rem 0.4rem' }}>Submissions</th>
                        <th style={{ width: '8%', textAlign: 'center', color: 'var(--primary-hover)', fontWeight: '700', fontSize: '0.75rem', letterSpacing: '0.04em', textTransform: 'uppercase', padding: '0.65rem 0.4rem' }}>Status</th>
                        <th style={{ width: '8%', textAlign: 'center', color: 'var(--primary-hover)', fontWeight: '700', fontSize: '0.75rem', letterSpacing: '0.04em', textTransform: 'uppercase', padding: '0.65rem 0.4rem' }}>Created</th>
                        <th style={{ width: '9%', textAlign: 'center', color: 'var(--primary-hover)', fontWeight: '700', fontSize: '0.75rem', letterSpacing: '0.04em', textTransform: 'uppercase', padding: '0.65rem 0.4rem' }}>Closing Date</th>
                        <th style={{ width: '12%', textAlign: 'center', color: 'var(--primary-hover)', fontWeight: '700', fontSize: '0.75rem', letterSpacing: '0.04em', textTransform: 'uppercase', padding: '0.65rem 0.4rem' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {getCurrentForms().map((form) => (
                        <tr key={form._id}>
                          <td style={{ verticalAlign: 'middle', padding: '0.45rem 0.6rem' }}>
                            <div>
                              <strong style={{ fontSize: '0.86rem', color: 'var(--text-primary)' }}>{form.title}</strong>
                              {form.description && (
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                                  {form.description.substring(0, 50)}...
                                </div>
                              )}
                            </div>
                          </td>
                          <td style={{ verticalAlign: 'middle', padding: '0.45rem 0.6rem' }}>
                            {form.formType === 'candidate_profile' ? (
                              <>
                                <div style={{ fontWeight: 500, fontSize: '0.84rem', color: 'var(--text-primary)' }}>{form.position}</div>
                                {form.formCategory === 'teaching' && form.department && (
                                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{form.department}</div>
                                )}
                                {form.formCategory === 'non_teaching' && (
                                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Non-Teaching</div>
                                )}
                              </>
                            ) : (
                              <Badge bg="info" style={{ fontSize: '0.72rem', padding: '0.28rem 0.45rem' }}>N/A</Badge>
                            )}
                          </td>
                          <td style={{ verticalAlign: 'middle', padding: '0.45rem 0.6rem' }}>
                            <div className="d-flex align-items-center gap-1 flex-wrap">
                              {getFormCategoryBadge(form)}
                              {getFormTypeBadge(form.formType)}
                            </div>
                          </td>
                          <td className="text-center" style={{ verticalAlign: 'middle', padding: '0.45rem 0.4rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                            {form.submissionCount}
                          </td>
                          <td className="text-center" style={{ verticalAlign: 'middle', padding: '0.45rem 0.4rem' }}>
                            {getStatusBadge(form.isActive)}
                          </td>
                          <td className="text-center" style={{ verticalAlign: 'middle', padding: '0.45rem 0.4rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                            {new Date(form.createdAt).toLocaleDateString()}
                          </td>
                          <td className="text-center" style={{ verticalAlign: 'middle', padding: '0.45rem 0.4rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                            {canWrite && form.formType === 'candidate_profile' ? (
                              <Form.Control
                                type="date"
                                size="sm"
                                value={form.closingDate ? new Date(form.closingDate).toISOString().split('T')[0] : ''}
                                onChange={(e) => handleDirectClosingDateChange(form._id, e.target.value)}
                                title="Change Closing Date"
                                style={{
                                  fontSize: '0.78rem',
                                  padding: '0.2rem 0.4rem',
                                  minWidth: '125px',
                                  margin: '0 auto',
                                  borderRadius: '6px',
                                  border: '1px solid var(--border)'
                                }}
                              />
                            ) : (
                              form.closingDate ? new Date(form.closingDate).toLocaleDateString() : '—'
                            )}
                          </td>
                          <td className="text-center" style={{ verticalAlign: 'middle', padding: '0.45rem 0.4rem' }}>
                            <div className="d-flex gap-1 justify-content-center align-items-center">
                              {canWrite && (
                                <>
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    title="Edit Form"
                                    onClick={() => handleEditForm(form)}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      width: '28px',
                                      height: '28px',
                                      padding: 0,
                                      borderRadius: '6px',
                                      background: 'linear-gradient(135deg, var(--primary) 0%, var(--primary-hover) 100%)',
                                      border: 'none',
                                      color: '#fff'
                                    }}
                                  >
                                    <FaEdit size={13} />
                                  </Button>
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    title="Duplicate Job"
                                    onClick={() => handleDuplicateForm(form)}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      width: '28px',
                                      height: '28px',
                                      padding: 0,
                                      borderRadius: '6px',
                                      background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
                                      border: 'none',
                                      color: '#fff'
                                    }}
                                  >
                                    <FaClone size={12} />
                                  </Button>
                                </>
                              )}
                              <Button
                                variant="info"
                                size="sm"
                                title="QR Code"
                                onClick={() => handleShowQRCode(form)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  width: '28px',
                                  height: '28px',
                                  padding: 0,
                                  borderRadius: '6px',
                                  background: 'linear-gradient(135deg, #0284c7 0%, var(--secondary) 100%)',
                                  border: 'none',
                                  color: '#fff'
                                }}
                              >
                                <FaQrcode size={13} />
                              </Button>
                              <Button
                                variant="success"
                                size="sm"
                                title="Copy Link"
                                onClick={() => copyToClipboard(`${window.location.origin}/form/${form.uniqueLink}`)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  width: '28px',
                                  height: '28px',
                                  padding: 0,
                                  borderRadius: '6px',
                                  background: 'linear-gradient(135deg, var(--success) 0%, var(--success) 100%)',
                                  border: 'none',
                                  color: '#fff'
                                }}
                              >
                                <FaCopy size={13} />
                              </Button>
                              {canWrite && (
                                <>
                                  <Button
                                    variant={form.isActive ? "warning" : "success"}
                                    size="sm"
                                    title={form.isActive ? 'Deactivate Form' : 'Activate Form'}
                                    onClick={() => handleToggleStatus(form._id, form.isActive)}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      width: '28px',
                                      height: '28px',
                                      padding: 0,
                                      borderRadius: '6px',
                                      background: form.isActive ? 'var(--warning)' : 'var(--success)',
                                      borderColor: form.isActive ? 'var(--warning)' : 'var(--success)',
                                      color: '#fff'
                                    }}
                                  >
                                    <FaPowerOff size={12} />
                                  </Button>
                                  <Button
                                    variant="outline-danger"
                                    size="sm"
                                    title="Delete Form"
                                    onClick={() => handleDeleteForm(form._id)}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      width: '28px',
                                      height: '28px',
                                      padding: 0,
                                      borderRadius: '6px'
                                    }}
                                  >
                                    <FaTrashAlt size={12} />
                                  </Button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}
            {!loading && getCurrentForms().length === 0 && (
              <div className="text-center py-4">
                <p className="text-muted">
                  {activeTab === 'all' ? 'No forms found.' :
                   activeTab === 'teaching' ? 'No teaching forms found.' :
                   activeTab === 'non_teaching' ? 'No non-teaching forms found.' :
                   activeTab === 'feedback' ? 'No feedback forms found.' :
                   'No forms found.'}
                </p>
              </div>
            )}
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Create Form Modal */}
      <Modal
        show={showCreateModal}
        onHide={() => {
          setShowCreateModal(false);
          setEditingForm(null);
          resetFormData();
        }}
        size="xl"
        centered
        className="form-modal"
      >
        <style>{`
          .form-modal .modal-dialog {
            max-width: 1400px !important;
            width: 95% !important;
          }
        `}</style>
        <Modal.Header 
          closeButton 
          style={{ 
            background: 'var(--primary)',
            color: 'white',
            border: 'none',
            padding: '1.5rem'
          }}
        >
          <Modal.Title style={{ fontSize: '1.5rem', fontWeight: 600 }}>
            {editingForm ? '✏️ Edit Recruitment Form' : '➕ Create New Recruitment Form'}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body style={{ 
          maxHeight: '80vh', 
          overflowY: 'auto',
          padding: '2rem',
          background: 'var(--background)'
        }}>
          <Form onSubmit={handleCreateForm} className="form-creation-form">
                      <div style={{ 
                        background: 'white', 
                        padding: '1.5rem', 
                        borderRadius: '10px', 
                        marginBottom: '1.5rem',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                      }}>
                        <h6 style={{ 
                          color: 'var(--primary)', 
                          fontWeight: 600, 
                          marginBottom: '1.25rem',
                          paddingBottom: '0.75rem',
                          borderBottom: '2px solid var(--border)'
                        }}>
                          📋 Basic Information
                        </h6>
                        <Row>
                          <Col md={12}>
                            <Form.Group className="mb-3">
                              <Form.Label style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Job Title *</Form.Label>
                              <Form.Control
                                type="text"
                                value={formData.title}
                                onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                                required
                                style={{ 
                                  border: '1px solid #ced4da',
                                  borderRadius: '6px',
                                  padding: '0.75rem'
                                }}
                              />
                            </Form.Group>
                          </Col>
                        </Row>
                      </div>
          
                      {formData.formType === 'candidate_profile' && (
                        <div style={{ 
                          background: 'white', 
                          padding: '1.5rem', 
                          borderRadius: '10px', 
                          marginBottom: '1.5rem',
                          boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                        }}>
                          <h6 style={{ 
                            color: 'var(--primary)', 
                            fontWeight: 600, 
                            marginBottom: '1.25rem',
                            paddingBottom: '0.75rem',
                            borderBottom: '2px solid var(--border)'
                          }}>
                            🎯 Candidate Profile Details
                          </h6>
                          {!editingForm && (
                            <Row>
                              <Col md={12}>
                                <Form.Group className="mb-3">
                                  <Form.Label style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Quick Templates</Form.Label>
                                  <div className="d-flex gap-2">
                                    <Button
                                      variant="outline-primary"
                                      size="sm"
                                      onClick={loadTeachingTemplate}
                                      type="button"
                                      style={{ 
                                        borderRadius: '6px',
                                        borderWidth: '1.5px',
                                        fontWeight: 500
                                      }}
                                    >
                                      📚 Teaching Template
                                    </Button>
                                    <Button
                                      variant="outline-secondary"
                                      size="sm"
                                      onClick={loadNonTeachingTemplate}
                                      type="button"
                                      style={{ 
                                        borderRadius: '6px',
                                        borderWidth: '1.5px',
                                        fontWeight: 500
                                      }}
                                    >
                                      💼 Non-Teaching Template
                                    </Button>
                                  </div>
                                </Form.Group>
                              </Col>
                            </Row>
                          )}
                          <Row>
                            <Col md={formData.formCategory === 'teaching' ? 4 : 6}>
                              <Form.Group className="mb-3">
                                <Form.Label style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Campus *</Form.Label>
                                <Form.Select
                                  value={formData.campus}
                                  onChange={(e) => setFormData(prev => ({ ...prev, campus: e.target.value, department: '' }))}
                                  required={formData.formType === 'candidate_profile'}
                                  isInvalid={formData.formType === 'candidate_profile' && !formData.campus}
                                  style={{ 
                                    border: '1px solid #ced4da',
                                    borderRadius: '6px',
                                    padding: '0.75rem'
                                  }}
                                >
                                  <option value="">Select Campus</option>
                                  {sdmsColleges.map((college) => (
                                    <option key={college.id} value={college.name}>
                                      {college.code ? `${college.code} - ` : ''}{college.name}
                                    </option>
                                  ))}
                                  {formData.campus && !sdmsColleges.some((c) => c.name === formData.campus) && (
                                    <option value={formData.campus}>{formData.campus}</option>
                                  )}
                                </Form.Select>
                              </Form.Group>
                            </Col>
                            {/* Department field - only shown for teaching forms */}
                            {formData.formCategory === 'teaching' && (
                              <Col md={4}>
                                <Form.Group className="mb-3">
                                  <Form.Label style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                                    Department *
                                  </Form.Label>
                                  {!formData.campus ? (
                                    <Form.Control
                                      type="text"
                                      value={formData.department}
                                      disabled
                                      placeholder="Select campus first"
                                      style={{ 
                                        border: '1px solid #ced4da',
                                        borderRadius: '6px',
                                        padding: '0.75rem',
                                        backgroundColor: 'var(--border)'
                                      }}
                                    />
                                  ) : departmentsLoading ? (
                                    <Form.Select
                                      disabled
                                      style={{ 
                                        border: '1px solid #ced4da',
                                        borderRadius: '6px',
                                        padding: '0.75rem',
                                        backgroundColor: 'var(--border)'
                                      }}
                                    >
                                      <option>Loading departments...</option>
                                    </Form.Select>
                                  ) : availableDepartments.length > 0 ? (
                                    <Form.Select
                                      value={formData.department}
                                      onChange={(e) => setFormData(prev => ({ ...prev, department: e.target.value }))}
                                      required={formData.formType === 'candidate_profile'}
                                      style={{ 
                                        border: '1px solid #ced4da',
                                        borderRadius: '6px',
                                        padding: '0.75rem'
                                      }}
                                    >
                                      <option value="">Select Department</option>
                                      {availableDepartments.map((dept, idx) => (
                                        <option key={idx} value={dept}>{dept}</option>
                                      ))}
                                    </Form.Select>
                                  ) : (
                                    <Form.Control
                                      type="text"
                                      value={formData.department}
                                      onChange={(e) => setFormData(prev => ({ ...prev, department: e.target.value }))}
                                      required={formData.formType === 'candidate_profile'}
                                      placeholder="No departments found. Enter manually"
                                      style={{ 
                                        border: '1px solid #ced4da',
                                        borderRadius: '6px',
                                        padding: '0.75rem'
                                      }}
                                    />
                                  )}
                                </Form.Group>
                              </Col>
                            )}
                            <Col md={formData.formCategory === 'teaching' ? 4 : 6}>
                              <Form.Group className="mb-3">
                                <Form.Label style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                                  {formData.formCategory === 'teaching' ? 'Subject/Position' : 'Position/Designation'} *
                                </Form.Label>
                                <Form.Control
                                  type="text"
                                  value={formData.position}
                                  onChange={(e) => setFormData(prev => ({ ...prev, position: e.target.value }))}
                                  required={formData.formType === 'candidate_profile'}
                                  style={{ 
                                    border: '1px solid #ced4da',
                                    borderRadius: '6px',
                                    padding: '0.75rem'
                                  }}
                                />
                              </Form.Group>
                            </Col>
                          </Row>
                          {formData.formType === 'candidate_profile' && (
                            <Row className="mt-3">
                              <Col md={6}>
                                <Form.Group className="mb-3">
                                  <Form.Label style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Closing Date *</Form.Label>
                                  <Form.Control
                                    type="date"
                                    value={formData.closingDate}
                                    onChange={(e) => setFormData(prev => ({ ...prev, closingDate: e.target.value }))}
                                    required={formData.formType === 'candidate_profile'}
                                    min={new Date().toISOString().split('T')[0]}
                                    style={{ 
                                      border: '1px solid #ced4da',
                                      borderRadius: '6px',
                                      padding: '0.75rem'
                                    }}
                                  />
                                  <Form.Text className="text-muted">
                                    Form will automatically be disabled after this date
                                  </Form.Text>
                                </Form.Group>
                              </Col>
                              <Col md={6}>
                                <Form.Group className="mb-3">
                                  <Form.Label style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Number of Vacancies *</Form.Label>
                                  <Form.Control
                                    type="number"
                                    min="1"
                                    value={formData.vacancies}
                                    onChange={(e) => setFormData(prev => ({ ...prev, vacancies: parseInt(e.target.value) || 1 }))}
                                    required={formData.formType === 'candidate_profile'}
                                    style={{ 
                                      border: '1px solid #ced4da',
                                      borderRadius: '6px',
                                      padding: '0.75rem'
                                    }}
                                  />
                                  <Form.Text className="text-muted">
                                    Total number of positions available for this role
                                  </Form.Text>
                                </Form.Group>
                              </Col>
                            </Row>
                          )}
                        </div>
                      )}
          
                      <div style={{ 
                        background: 'white', 
                        padding: '1.5rem', 
                        borderRadius: '10px', 
                        marginBottom: '1.5rem',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                      }}>
                        <Form.Group className="mb-3">
                          <Form.Label style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Description</Form.Label>
                          <Form.Control
                            as="textarea"
                            rows={3}
                            value={formData.description}
                            onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                            placeholder={
                              formData.formType === 'candidate_profile'
                                ? "Describe the job requirements and expectations..."
                                : "Describe the purpose and criteria for this feedback form..."
                            }
                            style={{ 
                              border: '1px solid #ced4da',
                              borderRadius: '6px',
                              padding: '0.75rem',
                              resize: 'vertical'
                            }}
                          />
                        </Form.Group>
                      </div>

            {/* Form Fields Section */}
            <div className="mb-4" style={{ 
              background: 'white', 
              padding: '1.5rem', 
              borderRadius: '10px',
              boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
            }}>
              <div style={{
                marginBottom: '1.5rem',
                paddingBottom: '1rem',
                borderBottom: '2px solid var(--border)'
              }}>
                <h5 style={{ 
                  color: 'var(--primary)', 
                  fontWeight: 600, 
                  margin: 0
                }}>
                  📝 Form Fields
                </h5>
              </div>

              {formData.formFields.map((field, index) => (
                <Card 
                  key={index} 
                  className="mb-3"
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
                    transition: 'all 0.2s ease'
                  }}
                >
                  <Card.Body style={{ padding: '1.25rem' }}>
                    <Row className="align-items-end">
                      <Col md={3}>
                        <Form.Group className="mb-2">
                          <Form.Label>Field Name *</Form.Label>
                          <Form.Control
                            type="text"
                            value={field.fieldName}
                            onChange={(e) => updateFormField(index, 'fieldName', e.target.value)}
                            required
                          />
                        </Form.Group>
                      </Col>
                      <Col md={3}>
                        <Form.Group className="mb-2">
                          <Form.Label>Field Type *</Form.Label>
                          <Form.Select
                            value={field.fieldType}
                            onChange={(e) => updateFormField(index, 'fieldType', e.target.value)}
                            required
                          >
                            <option value="text">Text</option>
                            <option value="email">Email</option>
                            <option value="number">Number</option>
                            <option value="date">Date</option>
                            <option value="textarea">Textarea</option>
                            <option value="select">Select</option>
                            <option value="file">File</option>
                            {formData.formType === 'feedback_form' && (
                              <>
                                <option value="rating">Rating (1-5)</option>
                                <option value="yes_no">Yes/No</option>
                              </>
                            )}
                          </Form.Select>
                        </Form.Group>
                      </Col>
                      <Col md={2}>
                        <Form.Group className="mb-2">
                          <Form.Label>Required</Form.Label>
                          <Form.Check
                            type="checkbox"
                            checked={field.required}
                            onChange={(e) => updateFormField(index, 'required', e.target.checked)}
                          />
                        </Form.Group>
                      </Col>
                      <Col md={3}>
                        <Form.Group className="mb-2">
                          <Form.Label>Placeholder</Form.Label>
                          <Form.Control
                            type="text"
                            value={field.placeholder}
                            onChange={(e) => updateFormField(index, 'placeholder', e.target.value)}
                          />
                        </Form.Group>
                      </Col>
                      <Col md={1}>
                        <Form.Group className="mb-2">
                          <Form.Label style={{ visibility: 'hidden' }}>Remove</Form.Label>
                          <Button
                            variant="outline-danger"
                            size="sm"
                            onClick={() => removeFormField(index)}
                            style={{
                              borderRadius: '6px',
                              borderWidth: '1.5px',
                              fontWeight: 600,
                              width: '100%',
                              height: '38px'
                            }}
                          >
                            🗑️
                          </Button>
                        </Form.Group>
                      </Col>
                    </Row>
                                              {field.fieldType === 'select' && (
                                                <Row className="mt-2">
                                                  <Col>
                                                    <Form.Group>
                                                      <Form.Label>Options (comma-separated)</Form.Label>
                                                      <Form.Control
                                                        type="text"
                                                        placeholder="Option 1, Option 2, Option 3"
                                                        value={field.options?.join(', ') || ''}
                                                        onChange={(e) => updateFormField(index, 'options', e.target.value.split(',').map(opt => opt.trim()).filter(opt => opt))}
                                                      />
                                                    </Form.Group>
                                                  </Col>
                                                </Row>
                                              )}
                                            </Card.Body>
                                          </Card>
                                        ))}
                                        
                                        {/* Add Field Button at Bottom */}
                                        <div className="mt-3 mb-3" style={{ textAlign: 'center' }}>
                                          <Button 
                                            variant="primary" 
                                            size="md" 
                                            onClick={addFormField}
                                            style={{
                                              borderRadius: '8px',
                                              fontWeight: 600,
                                              padding: '0.75rem 2rem',
                                              boxShadow: '0 2px 8px rgba(102, 126, 234, 0.4)',
                                              background: 'var(--primary)',
                                              border: 'none',
                                              fontSize: '1rem'
                                            }}
                                          >
                                            ➕ Add Field
                                          </Button>
                                        </div>
                                      </div>

            <div className="d-flex justify-content-end gap-2" style={{
              paddingTop: '1.5rem',
              borderTop: '2px solid var(--border)',
              marginTop: '1.5rem',
              background: 'white',
              padding: '1.5rem',
              borderRadius: '10px',
              boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
            }}>
              <Button 
                variant="secondary" 
                onClick={() => {
                  setShowCreateModal(false);
                  setEditingForm(null);
                  resetFormData();
                }}
                style={{
                  borderRadius: '6px',
                  padding: '0.75rem 1.5rem',
                  fontWeight: 500,
                  minWidth: '120px'
                }}
              >
                Cancel
              </Button>
              <Button 
                variant="primary" 
                type="submit" 
                disabled={submitting}
                style={{
                  borderRadius: '6px',
                  padding: '0.75rem 1.5rem',
                  fontWeight: 500,
                  minWidth: '150px',
                  background: 'var(--primary)',
                  border: 'none',
                  boxShadow: '0 4px 6px rgba(102, 126, 234, 0.3)'
                }}
              >
                {submitting ? (
                  <>
                    <Spinner as="span" animation="border" size="sm" className="me-2" />
                    {editingForm ? 'Updating...' : 'Creating...'}
                  </>
                ) : (
                  editingForm ? '✏️ Update Form' : '➕ Create Form'
                )}
              </Button>
            </div>
          </Form>
        </Modal.Body>
      </Modal>
      
            {/* QR Code Modal */}
            <Modal
              show={showQRModal}
              onHide={() => setShowQRModal(false)}
              size="md"
              centered
            >
              <Modal.Header closeButton>
                <Modal.Title>QR Code & Form Access</Modal.Title>
              </Modal.Header>
              <Modal.Body className="text-center">
                {selectedForm && (
                  <div>
                    <h5 className="mb-3">{selectedForm.title}</h5>
                    {selectedForm.qrCode?.data ? (
                      <div>
                        <img
                          src={selectedForm.qrCode.data}
                          alt="QR Code"
                          className="img-fluid mb-3"
                          style={{ maxWidth: '300px' }}
                        />
                        <div className="mb-3">
                          <strong>Form Link:</strong>
                          <br />
                          <code className="bg-light p-2 d-block mt-2">
                            {selectedForm.qrCode.url}
                          </code>
                        </div>
                        <Button
                          variant="success"
                          className="me-2"
                          onClick={() => copyToClipboard(selectedForm.qrCode.url)}
                        >
                          Copy Link
                        </Button>
                        <Button
                          variant="info"
                          onClick={() => handleRegenerateQR(selectedForm._id)}
                        >
                          Regenerate QR
                        </Button>
                      </div>
                    ) : (
                      <div>
                        <p className="text-muted mb-3">No QR code generated yet.</p>
                        <Button
                          variant="primary"
                          onClick={() => handleRegenerateQR(selectedForm._id)}
                        >
                          Generate QR Code
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </Modal.Body>
              <Modal.Footer>
                <Button variant="secondary" onClick={() => setShowQRModal(false)}>
                  Close
                </Button>
              </Modal.Footer>
            </Modal>
            <ToastNotificationContainer 
              toast={toast} 
              onClose={() => setToast({ type: '', message: '' })} 
            />
          </Container>
        );
      };
      
      export default FormsManagement;
