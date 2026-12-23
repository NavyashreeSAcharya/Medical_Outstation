sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/Fragment",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator"
], function (Controller, JSONModel, Fragment, MessageToast, MessageBox, Filter, FilterOperator) {
    "use strict";

    var DEFAULT_EMAIL = "shivashankar@mrpl.co.in";
    var ROLE_FLAG = "HR";

    function createEmptyHREmployee() {

        return {
            pernr: "",
            ename: "",
            designation: "",
            email: ""
        };

    }

    return Controller.extend(
        "outstation.medicaloutstation.controller.Outstation",
        {

            onInit: function () {

                this._sLoggedInPernr = "";
                this._sSearchQuery = "";
                this._bIsHrDialog = false;
                this._bIsEditMode = false;
                this._sEditPath = null;
                this._aOwnDependants = [];
                this._pHrEmpVHDialog = null;
                this._pOutstationDialog = null;

                var oUserData = {
                    name: "",
                    OutstationUser: false,
                    OutstationHR: false
                };

                var oUserModel = new JSONModel(oUserData);

                this.getView().setModel(oUserModel, "user");

                this._applyRoleFlags(oUserModel);

                var oFormData = {
                    empCode: "",
                    empName: "",
                    designation: "",
                    dependants: [],
                    outstationRecords: []
                };

                var oFormModel = new JSONModel(oFormData);

                this.getView().setModel(oFormModel, "form");

                oFormModel.setProperty("/hrSelectedEmployee", createEmptyHREmployee());
                oFormModel.setProperty("/outstationRecord", this._createEmptyRecord(false));

                this._applyTableFilters();

                this._loadDependants({ isHr: false });

            },

            _applyRoleFlags: function (oUserModel) {

                var bIsHr = String(ROLE_FLAG || "").trim().toUpperCase() === "HR";

                oUserModel.setData({
                    name: "",
                    OutstationUser: true,
                    OutstationHR: bIsHr
                });

            },

            _form: function () {

                return this.getView().getModel("form");

            },

            _odata: function () {

                var oComp = this.getOwnerComponent();

                if (oComp && oComp.getModel()) {
                    return oComp.getModel();
                }

                return this.getView().getModel();

            },

            _getLaunchpadEmail: function () {

                return DEFAULT_EMAIL.toLowerCase();

            },

            // _getLaunchpadEmail: function () {
            //     if (sap.ushell && sap.ushell.Container) {
            //         var oUserInfo = sap.ushell.Container.getService("UserInfo");
            //         if (oUserInfo && oUserInfo.getEmail()) {
            //             return oUserInfo.getEmail();
            //         }
            //     }
            //     return DEFAULT_EMAIL;
            // },

            _createEmptyRecord: function (bForHr) {

                var oForm = this._form();
                var oHr = (oForm && oForm.getProperty("/hrSelectedEmployee")) || createEmptyHREmployee();

                return {
                    pernr: bForHr ? String(oHr.pernr || "").trim() : this._sLoggedInPernr,
                    usr_id: bForHr ? String(oHr.email || "").trim().toUpperCase() : DEFAULT_EMAIL,
                    empName: bForHr ? oHr.ename : (oForm && oForm.getProperty("/empName")),
                    designation: bForHr ? oHr.designation : (oForm && oForm.getProperty("/designation")),
                    dependantName: "",
                    relation: "SELF",
                    formdate: "",
                    todate: "",
                    place: "",
                    purposeToVisit: ""
                };

            },

            _resetHRSelection: function () {

                var oForm = this._form();

                if (!oForm) {
                    return;
                }

                oForm.setProperty("/hrSearchText", "");
                oForm.setProperty("/hrSelectedEmployee", createEmptyHREmployee());
                oForm.setProperty("/dependants", []);

                this._applyTableFilters();

            },

            onHrSearchChange: function () {

                var oForm = this._form();
                var sSearch = String((oForm && oForm.getProperty("/hrSearchText")) || "").trim();

                if (!sSearch) {
                    this._resetHRSelection();
                }

            },

            onClearHrSearch: function (oEvent) {

                if (oEvent && oEvent.getId() === "liveChange" && String(oEvent.getParameter("value") || "").trim()) {
                    return;
                }

                this._resetHRSelection();

            },

            onEmployeeValueHelp: function () {

                var oForm = this._form();

                if (!oForm) {
                    return;
                }

                var oView = this.getView();
                var that = this;

                if (!this._pHrEmpVHDialog) {

                    this._pHrEmpVHDialog = Fragment.load({
                        id: oView.getId(),
                        name: "outstation.medicaloutstation.view.fragments.EmployeeValueHelp",
                        controller: this
                    }).then(function (oDialog) {

                        oView.addDependent(oDialog);

                        return oDialog;

                    });

                }

                var pDialog = this._pHrEmpVHDialog;

                var fnOpen = function () {

                    pDialog.then(function (oDialog) {

                        var oBinding = oDialog.getBinding("items");

                        if (oBinding) {
                            oBinding.filter([]);
                        }

                        oDialog.open("");

                    });

                };

                var aExistingPool = oForm.getProperty("/hrEmployeePool") || [];

                if (aExistingPool.length) {
                    fnOpen();
                    return;
                }

                var oEmpService = this.getOwnerComponent().getModel("empModel");

                if (!oEmpService) {
                    MessageBox.error("employeeService model is not configured.");
                    return;
                }

                oEmpService.read("/ZC_EmployeeValueHelp", {

                    urlParameters: {
                        $select: "Emp_Code, Emp_name, Emp_Desg, Emp_email"
                    },

                    success: function (oData) {

                        var aResults = (oData && oData.results) || [];
                        var aList = aResults.map(function (oEmp) {

                            return {
                                pernr: String(oEmp.Emp_Code || "").trim(),
                                ename: oEmp.Emp_name,
                                designation: oEmp.Emp_Desg,
                                email: String(oEmp.Emp_email || "").trim().toLowerCase()
                            };

                        });

                        oForm.setProperty("/hrEmployeePool", aList);

                        fnOpen();

                    },

                    error: function (oError) {

                        console.error("Error loading employee details:", oError);

                        MessageBox.error("Failed to load employee details.");

                    }

                });

            },

            onValueHelpSearch: function (oEvent) {

                var sVal = String(oEvent.getParameter("value") || "").trim();
                var oBinding = oEvent.getSource().getBinding("items");

                if (!oBinding) {
                    return;
                }

                if (!sVal) {
                    oBinding.filter([]);
                    return;
                }

                oBinding.filter([
                    new Filter({
                        and: false,
                        filters: [
                            new Filter("pernr", FilterOperator.Contains, sVal),
                            new Filter("ename", FilterOperator.Contains, sVal),
                            new Filter("designation", FilterOperator.Contains, sVal)
                        ]
                    })
                ]);

            },

            onValueHelpConfirm: function (oEvent) {

                var oItem = oEvent.getParameter("selectedItem");
                var oCtx = oItem && oItem.getBindingContext("form");
                var oForm = this._form();

                if (!oCtx || !oForm) {
                    return;
                }

                var oEmp = oCtx.getObject();

                var oSelected = {
                    pernr: String(oEmp.pernr || "").trim(),
                    ename: oEmp.ename,
                    designation: oEmp.designation,
                    email: String(oEmp.email || "").trim().toLowerCase()
                };

                oForm.setProperty("/hrSelectedEmployee", oSelected);
                oForm.setProperty("/hrSearchText", oSelected.pernr + " - " + oSelected.ename);
                oForm.setProperty("/outstationRecord", this._createEmptyRecord(true));

                this._applyTableFilters();

                this._loadDependants({
                    isHr: true,
                    usr_id: oSelected.email,
                    pernr: oSelected.pernr
                });

                var oBinding = oEvent.getSource().getBinding("items");

                if (oBinding) {
                    oBinding.filter([]);
                }

            },

            onValueHelpCancel: function (oEvent) {

                var oBinding = oEvent.getSource().getBinding("items");

                if (oBinding) {
                    oBinding.filter([]);
                }

            },

            onSearchOutstation: function (oEvent) {

                var oSource = oEvent.getSource();
                var vQuery = oEvent.getParameter("query");

                if (vQuery === undefined) {
                    vQuery = oEvent.getParameter("newValue");
                }
                if (vQuery === undefined) {
                    vQuery = oEvent.getParameter("value");
                }
                if (vQuery === undefined && oSource.getValue) {
                    vQuery = oSource.getValue();
                }

                this._sSearchQuery = String(vQuery || "").trim().toLowerCase();

                this._applyTableFilters();

            },

            _bindTableFilter: function (sTableId, oOwnerFilter, oSearchFilter) {

                var oTable = this.byId(sTableId);
                var oBinding = oTable && oTable.getBinding("items");

                if (!oBinding) {
                    return;
                }

                var aFilters = oSearchFilter
                    ? [new Filter({ and: true, filters: [oOwnerFilter, oSearchFilter] })]
                    : [oOwnerFilter];

                oBinding.filter(aFilters);

            },

            _applyTableFilters: function () {

                var oForm = this._form();
                var sQuery = this._sSearchQuery;
                var oSearchFilter = null;

                if (sQuery) {
                    var aFields = [
                        "pernr", "usr_id", "empName", "designation",
                        "dependantName", "relation", "formdate", "todate",
                        "place", "purposeToVisit"
                    ];

                    oSearchFilter = new Filter({
                        and: false,
                        filters: aFields.map(function (sField) {

                            return new Filter({
                                path: sField,
                                operator: FilterOperator.Contains,
                                value1: sQuery,
                                caseSensitive: false
                            });

                        })
                    });
                }

                var sLoggedPernr = String(this._sLoggedInPernr || "").trim();
                var sTargetEmail = String(this._getLaunchpadEmail() || "").trim().toLowerCase();

                var oOwnerFilter = new Filter({
                    path: "pernr",
                    test: function (vPernr) {

                        var sRowPernr = String(vPernr || "").trim();

                        return sLoggedPernr ? sRowPernr === sLoggedPernr : Boolean(sTargetEmail);

                    }
                });

                var oSelectedEmp = oForm && oForm.getProperty("/hrSelectedEmployee");
                var sHrPernr = String((oSelectedEmp && oSelectedEmp.pernr) || "").trim();

                var oHrFilter = sHrPernr
                    ? new Filter({
                        path: "pernr",
                        test: function (vPernr) {

                            return String(vPernr || "").trim() === sHrPernr;

                        }
                    })
                    : new Filter("pernr", FilterOperator.EQ, "__NO_SELECTION__");

                this._bindTableFilter("idoutstationClaimsTable", oOwnerFilter, oSearchFilter);
                this._bindTableFilter("idhrOutstationClaimsTable", oHrFilter, oSearchFilter);

            },

            _readEntityByEmail: function (oOData, sEntitySet, sEmail) {

                var sNorm = String(sEmail || "").trim().toLowerCase();

                if (!sNorm) {
                    return Promise.resolve({ rows: [], error: "" });
                }

                return new Promise(function (resolve) {

                    oOData.read(sEntitySet, {

                        filters: [
                            new Filter("USRID_LONG", FilterOperator.EQ, sNorm)
                        ],

                        success: function (oData) {

                            resolve({
                                rows: (oData && oData.results) || [],
                                error: ""
                            });

                        },

                        error: function (oError) {

                            resolve({
                                rows: [],
                                error: (oError && oError.message) || "Failed to load data."
                            });

                        }

                    });

                });

            },

            _loadDependants: async function (oOptions) {

                var oOData = this._odata();
                var oForm = this._form();

                if (!oOData || !oForm) {
                    return;
                }

                var bIsHr = Boolean(oOptions && oOptions.isHr);
                var oHrEmp = oForm.getProperty("/hrSelectedEmployee") || createEmptyHREmployee();
                var sEmail = String(
                    bIsHr ? ((oOptions && oOptions.usr_id) || oHrEmp.email) : this._getLaunchpadEmail()
                ).trim();

                oForm.setProperty("/dependants", []);

                if (!sEmail) {
                    return;
                }

                var oEmpRes = await this._readEntityByEmail(oOData, "/ZHR_EMPDETAILSSet", sEmail);

                if (oEmpRes.error) {
                    MessageBox.warning("Could not load employee details");
                    return;
                }

                var oEmp = oEmpRes.rows[0];

                if (!oEmp) {
                    if (bIsHr) {
                        MessageToast.show("No employee details found for selected user.");
                    }
                    return;
                }

                var sPernr = String(oEmp.PERNR || "").trim();
                var sResolvedEmail = String(oEmp.USRID_LONG || "").trim() || sEmail;

                if (bIsHr) {
                    oForm.setProperty("/hrSelectedEmployee", Object.assign({}, oHrEmp, {
                        pernr: oHrEmp.pernr || sPernr,
                        ename: oHrEmp.ename || oEmp.ENAME,
                        designation: oHrEmp.designation || oEmp.DESIGNATION,
                        email: (oHrEmp.email || sResolvedEmail).toLowerCase()
                    }));
                } else {
                    this._sLoggedInPernr = sPernr;
                    oForm.setProperty("/empCode", sPernr);
                    oForm.setProperty("/empName", oEmp.ENAME);
                    oForm.setProperty("/designation", oEmp.DESIGNATION);
                    oForm.setProperty("/outstationRecord/pernr", sPernr);
                    oForm.setProperty("/outstationRecord/usr_id", sResolvedEmail);
                    this._applyTableFilters();
                }

                var oMedRes = await this._readEntityByEmail(oOData, "/ZHR_GetMedSet", sEmail);
                var aRows = oMedRes.rows || [];

                var aDeps = aRows.map(function (oRow) {

                    return {
                        pernr: String(oRow.PERNR || "").trim() || sPernr,
                        usr_id: String(oRow.USRID_LONG || "").trim() || sResolvedEmail,
                        dependantName: String(oRow.DEPNAME || "").trim(),
                        relationshipType: String(oRow.RELATIONTYPE || "SELF").trim().toUpperCase(),
                        dob: oRow.DOB || ""
                    };

                }).filter(function (oDep) {

                    return Boolean(oDep.dependantName);

                });

                oForm.setProperty("/dependants", aDeps);

                if (!bIsHr) {
                    this._aOwnDependants = aDeps;
                } else if (!oOptions || !oOptions.preserveExisting) {
                    oForm.setProperty("/outstationRecord/dependantName", "");
                    oForm.setProperty("/outstationRecord/relation", "SELF");
                }

            },

            _openOutstationDialog: function (oData, bIsEdit, sEditPath, bForHr) {

                var oForm = this._form();

                if (!oForm) {
                    return;
                }

                if (bForHr && !bIsEdit) {
                    var oHrEmp = oForm.getProperty("/hrSelectedEmployee") || {};

                    if (!oHrEmp.pernr && !oHrEmp.email) {
                        MessageToast.show("Please select an employee before adding a record.");
                        return;
                    }
                }

                this._bIsEditMode = Boolean(bIsEdit);
                this._sEditPath = this._bIsEditMode ? sEditPath : null;
                this._bIsHrDialog = Boolean(bForHr);

                var oRecord = Object.assign(
                    this._createEmptyRecord(this._bIsHrDialog),
                    this._bIsEditMode ? oData : {}
                );

                oRecord.relation = String(oRecord.relation || "SELF").trim().toUpperCase();

                oForm.setProperty("/dialogMode", this._bIsHrDialog ? "hr" : "employee");
                oForm.setProperty("/dependants", this._bIsHrDialog ? [] : this._aOwnDependants);
                oForm.setProperty("/outstationRecord", oRecord);

                var oView = this.getView();

                if (!this._pOutstationDialog) {

                    this._pOutstationDialog = Fragment.load({
                        id: oView.getId(),
                        name: "outstation.medicaloutstation.view.fragments.AddOutstationDialog",
                        controller: this
                    }).then(function (oDialog) {

                        oView.addDependent(oDialog);

                        return oDialog;

                    });

                }

                this._pOutstationDialog.then(function (oDialog) {

                    oDialog.setTitle(
                        this._bIsEditMode ? "Edit Out of Station Record" : "Add Out of Station Record"
                    );

                    oDialog.open();

                    var sHrEmail = oRecord.usr_id || oForm.getProperty("/hrSelectedEmployee/email");

                    if (this._bIsHrDialog && sHrEmail) {
                        this._loadDependants({
                            isHr: true,
                            usr_id: sHrEmail,
                            preserveExisting: this._bIsEditMode
                        });
                    }

                }.bind(this));

            },

            onSelectDependant: function (oEvent) {

                var oCombo = oEvent.getSource();
                var oSelectedItem = oEvent.getParameter("selectedItem") || oCombo.getSelectedItem();
                var oCtx = oSelectedItem && oSelectedItem.getBindingContext("form");
                var oDep = oCtx && oCtx.getObject();
                var oForm = this._form();

                if (!oForm || !oDep) {
                    return;
                }

                oForm.setProperty("/outstationRecord/dependantName", oDep.dependantName || "");
                oForm.setProperty(
                    "/outstationRecord/relation",
                    String(oDep.relationshipType || oDep.relation || "SELF").trim().toUpperCase()
                );

                if (oDep.pernr) {
                    oForm.setProperty("/outstationRecord/pernr", String(oDep.pernr));
                }

                if (oDep.usr_id) {
                    oForm.setProperty("/outstationRecord/usr_id", String(oDep.usr_id));
                }

                oCombo.close();

            },

            OnAddOutStation: function () {

                this._openOutstationDialog(null, false, null, false);

            },

            onHrAddOutstation: function () {

                this._openOutstationDialog(null, false, null, true);

            },

            onHrRowPress: function (oEvent) {

                var oSource = oEvent.getSource();
                var oCtx = oSource.getBindingContext("form") || oSource.getBindingContext();

                if (oCtx) {
                    this._openOutstationDialog(
                        Object.assign({}, oCtx.getObject()),
                        true,
                        oCtx.getPath(),
                        true
                    );
                }

            },

            _validateRecord: function (oPayload, bIsEdit, sEditPath) {

                if (
                    (this._bIsHrDialog && !oPayload.usr_id && !oPayload.pernr) ||
                    !String(oPayload.dependantName || "").trim() ||
                    !String(oPayload.place || "").trim() ||
                    !oPayload.formdate ||
                    !oPayload.todate ||
                    !String(oPayload.purposeToVisit || "").trim()
                ) {
                    return "Please fill all required fields.";
                }

                var sFrom = oPayload.formdate.slice(0, 10);
                var sTo = oPayload.todate.slice(0, 10);
                var sToday = new Date().toISOString().slice(0, 10);

                if (isNaN(Date.parse(sFrom)) || isNaN(Date.parse(sTo))) {
                    return "Please enter valid From Date and To Date.";
                }

                if (sTo < sFrom) {
                    return "To Date cannot be before From Date.";
                }

                if (sFrom < sToday || sTo < sToday) {
                    return "Back dates are not allowed. Dates cannot be before today.";
                }

                var oForm = this._form();
                var aRecords = (oForm && oForm.getProperty("/outstationRecords")) || [];

                var bOverlap = aRecords.some(function (oRec, iIndex) {

                    if (!oRec || (bIsEdit && ("/outstationRecords/" + iIndex) === sEditPath)) {
                        return false;
                    }

                    var bSameEmp = (oPayload.pernr && oRec.pernr)
                        ? String(oRec.pernr || "").trim() === oPayload.pernr
                        : String(oRec.usr_id || "").trim().toLowerCase() === oPayload.usr_id.toLowerCase();

                    var bSameDep = String(oRec.dependantName || "").trim().toLowerCase() === String(oPayload.dependantName || "").trim().toLowerCase();
                    var sStart = String(oRec.formdate || "").slice(0, 10);
                    var sEnd = String(oRec.todate || "").slice(0, 10);

                    return bSameEmp && bSameDep && sStart && sEnd && sFrom <= sEnd && sTo >= sStart;

                });

                return bOverlap
                    ? "This dependant already has an outstation trip on the selected dates."
                    : "";

            },

            onSaveOutstation: function () {

                var oForm = this._form();

                if (!oForm) {
                    return;
                }

                var oRec = oForm.getProperty("/outstationRecord") || {};
                var oHr = oForm.getProperty("/hrSelectedEmployee") || createEmptyHREmployee();
                var bHr = this._bIsHrDialog;

                var oPayload = {
                    pernr: String(bHr ? (oRec.pernr || oHr.pernr) : (oRec.pernr || this._sLoggedInPernr) || "").trim(),
                    usr_id: String(bHr ? (oRec.usr_id || oHr.email) : (oRec.usr_id || DEFAULT_EMAIL) || "").trim(),
                    empName: bHr ? (oRec.empName || oHr.ename) : (oRec.empName || oForm.getProperty("/empName")),
                    designation: bHr ? (oRec.designation || oHr.designation) : (oRec.designation || oForm.getProperty("/designation")),
                    dependantName: String(oRec.dependantName || "").trim(),
                    relation: String(oRec.relation || "SELF").trim().toUpperCase(),
                    formdate: oRec.formdate,
                    todate: oRec.todate,
                    place: oRec.place,
                    purposeToVisit: oRec.purposeToVisit
                };

                var sError = this._validateRecord(oPayload, this._bIsEditMode, this._sEditPath);

                if (sError) {
                    MessageBox.error(sError);
                    return;
                }

                if (this._bIsEditMode && this._sEditPath) {
                    oForm.setProperty(
                        this._sEditPath,
                        Object.assign({}, oForm.getProperty(this._sEditPath), oPayload)
                    );
                    MessageToast.show("Out of station record updated.");
                } else {
                    var aRecords = (oForm.getProperty("/outstationRecords") || []).slice();
                    aRecords.push(oPayload);
                    oForm.setProperty("/outstationRecords", aRecords);
                    MessageToast.show("Out of station record saved.");
                }

                this._applyTableFilters();

                this.onCancelOutstation();

            },

            onCancelOutstation: function () {

                var bWasHr = this._bIsHrDialog;
                var oForm = this._form();

                this._bIsEditMode = false;
                this._sEditPath = null;
                this._bIsHrDialog = false;

                if (this._pOutstationDialog) {
                    this._pOutstationDialog.then(function (oDialog) {

                        if (oDialog && oDialog.isOpen()) {
                            oDialog.close();
                        }

                    });
                }

                if (oForm) {
                    oForm.setProperty("/dialogMode", "employee");
                    oForm.setProperty("/outstationRecord", this._createEmptyRecord(bWasHr));
                    oForm.setProperty("/dependants", this._aOwnDependants);
                }

            }

        }
    );
});