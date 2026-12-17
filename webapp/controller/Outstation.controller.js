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

    const DEFAULT_EMAIL = "SHIVASHANKAR@MRPL.CO.IN";
    const ROLE_FLAG = "HR";

    function toDayStartMs(vDate) {
        if (!vDate) {
            return NaN;
        }
        const oDate = new Date(vDate);
        oDate.setHours(0, 0, 0, 0);
        return oDate.getTime();
    }

    function extractODataError(oError) {
        let sMessage = (oError && oError.message) || "";
        if (oError && oError.responseText) {
            try {
                const oParsed = JSON.parse(oError.responseText);
                sMessage = (oParsed && oParsed.error && oParsed.error.message && oParsed.error.message.value) || sMessage;
            } catch (e) {
                // Keep fallback message
            }
        }
        return String(sMessage);
    }

    return Controller.extend("outstation.medicaloutstation.controller.Outstation", {

        onInit: function () {
            this._sLoggedInPernr = "";
            this._sCurrentPernr = "";
            this._sSearchQuery = "";
            this._bIsHrDialog = false;
            this._bIsEditMode = false;
            this._sEditPath = null;
            this._aOwnDependants = [];

            const oUserModel = new JSONModel({
                name: "",
                OutstationUser: false,
                OutstationHR: false
            });
            this.getView().setModel(oUserModel, "user");
            this._applyRoleFlags(oUserModel);

            const oFormModel = new JSONModel({
                empName: "",
                designation: "",
                dependants: [],
                outstationRecords: [],
                outstationRecord: this._createEmptyRecord(false)
            });
            this.getView().setModel(oFormModel, "form");
            this._applyTableFilters();
            this._loadDependants({ isHr: false });
        },

        _applyRoleFlags: function (oUserModel) {
            const sRole = String(ROLE_FLAG || "").trim().toUpperCase();
            oUserModel.setData({
                name: "",
                OutstationUser: sRole === "USER" || sRole === "BOTH",
                OutstationHR: sRole === "HR" || sRole === "BOTH"
            });
        },

        _getFormModel: function () {
            return this.getView() && this.getView().getModel("form");
        },

        _getODataModel: function () {
            const oComponent = this.getOwnerComponent && this.getOwnerComponent();
            return (oComponent && oComponent.getModel()) || (this.getView() && this.getView().getModel());
        },

        _getLaunchpadEmail: function () {
            return DEFAULT_EMAIL;
        },

        // _getLaunchpadEmail: function () {
        //     if (sap.ushell && sap.ushell.Container) {
        //         const oUserInfo = sap.ushell.Container.getService("UserInfo");
        //         if (oUserInfo && oUserInfo.getEmail()) {
        //             return oUserInfo.getEmail();
        //         }
        //     }
        //     return DEFAULT_EMAIL;
        // },

        _createEmptyRecord: function (bForHr) {
            const oFormModel = this._getFormModel();
            const sEmail = this._getLaunchpadEmail();

            return {
                pernr: bForHr ? "" : (this._sLoggedInPernr || this._sCurrentPernr || ""),
                usr_id: bForHr ? "" : sEmail,
                empName: bForHr ? "" : ((oFormModel && oFormModel.getProperty("/empName")) || ""),
                designation: bForHr ? "" : ((oFormModel && oFormModel.getProperty("/designation")) || ""),
                dependantName: "",
                relation: "SELF",
                formdate: "",
                todate: "",
                place: "",
                purposeToVisit: ""
            };
        },

        onHrPernrChange: async function (oEvent) {
            const oFormModel = this._getFormModel();
            const oEmpModel =
                (this.getOwnerComponent && this.getOwnerComponent().getModel("empModel")) ||
                (this.getView && this.getView().getModel("empModel"));
            const sEmpCode = String(
                (oEvent.getParameter("value") !== undefined
                    ? oEvent.getParameter("value")
                    : oEvent.getSource().getValue()) || ""
            ).trim();

            if (!oFormModel || !sEmpCode) {
                return;
            }

            oFormModel.setProperty("/outstationRecord/pernr", sEmpCode);
            oFormModel.setProperty("/outstationRecord/usr_id", "");

            let sEmail = "";
            if (oEmpModel) {
                const oEmp = await new Promise(function (resolve) {
                    oEmpModel.read("/ZC_EmployeeValueHelp", {
                        filters: [new Filter("Emp_Code", FilterOperator.EQ, sEmpCode)],
                        success: function (oData) {
                            resolve((oData && oData.results && oData.results[0]) || null);
                        },
                        error: function () {
                            resolve(null);
                        }
                    });
                });

                sEmail = String((oEmp && oEmp.Emp_email) || "").trim();
                oFormModel.setProperty("/outstationRecord/usr_id", sEmail);
                oFormModel.setProperty("/outstationRecord/empName", String((oEmp && oEmp.Emp_name) || ""));
                oFormModel.setProperty("/outstationRecord/designation", String((oEmp && oEmp.Emp_Desg) || ""));
            }

            this._loadDependants({ isHr: true, usr_id: sEmail });
        },

        onHrPernrLiveChange: function (oEvent) {
            const oInput = oEvent.getSource();
            const sTerm = String(
                oEvent.getParameter("value") !== undefined
                    ? oEvent.getParameter("value")
                    : oInput.getValue() || ""
            ).trim();
            const oBinding = oInput.getBinding("suggestionItems");

            if (!oBinding) {
                return;
            }

            if (!sTerm) {
                oBinding.filter([]);
                return;
            }

            const sUpper = sTerm.toUpperCase();
            const oFilter = new Filter({
                and: false,
                filters: [
                    new Filter("Emp_Code", FilterOperator.Contains, sTerm),
                    new Filter("Emp_name", FilterOperator.Contains, sUpper),
                    new Filter("Emp_email", FilterOperator.Contains, sUpper)
                ]
            });

            oBinding.filter([oFilter]);
        },

        onHrEmpSuggestionSelected: function (oEvent) {
            const oItem = oEvent.getParameter("selectedItem");
            const oFormModel = this._getFormModel();

            if (!oItem || !oFormModel) {
                return;
            }

            const oContext = oItem.getBindingContext("empModel");
            const oEmp = oContext && oContext.getObject();
            const sEmpCode = String((oEmp && oEmp.Emp_Code) || oItem.getKey() || "").trim();
            const sEmail = String((oEmp && oEmp.Emp_email) || "").trim();

            if (!sEmpCode) {
                return;
            }

            oFormModel.setProperty("/outstationRecord/pernr", sEmpCode);
            oFormModel.setProperty("/outstationRecord/usr_id", sEmail);
            oFormModel.setProperty("/outstationRecord/empName", String((oEmp && oEmp.Emp_name) || "").trim());
            oFormModel.setProperty("/outstationRecord/designation", String((oEmp && oEmp.Emp_Desg) || "").trim());

            this._loadDependants({ isHr: true, usr_id: sEmail });
        },

        onSearchOutstation: function (oEvent) {
            const oSource = oEvent && oEvent.getSource && oEvent.getSource();
            const vQuery = (oEvent && typeof oEvent.getParameter === "function")
                ? (oEvent.getParameter("query") ?? oEvent.getParameter("newValue") ?? oEvent.getParameter("value") ?? "")
                : ((oSource && typeof oSource.getValue === "function" && oSource.getValue()) || "");

            this._sSearchQuery = String(vQuery).trim().toLowerCase();
            this._applyTableFilters();
        },

        _buildSearchFilter: function (sQuery) {
            if (!sQuery) {
                return null;
            }

            const sSearchText = String(sQuery).toLowerCase();
            const aFields = [
                "pernr", "usr_id", "empName", "designation", "dependantName",
                "relation", "formdate", "todate", "place", "purposeToVisit"
            ];

            return new Filter({
                and: false,
                filters: aFields.map(function (sField) {
                    return new Filter({
                        path: sField,
                        operator: FilterOperator.Contains,
                        value1: sSearchText,
                        caseSensitive: false
                    });
                })
            });
        },

        _buildOwnerFilter: function () {
            const sTargetPernr = String(this._sLoggedInPernr || "").trim();
            const sTargetEmail = String(this._getLaunchpadEmail() || DEFAULT_EMAIL).trim().toLowerCase();

            if (sTargetPernr) {
                return new Filter({
                    path: "pernr",
                    test: function (vValue) {
                        return String(vValue || "").trim() === sTargetPernr;
                    }
                });
            }

            if (sTargetEmail) {
                return new Filter({
                    path: "usr_id",
                    test: function (vValue) {
                        return String(vValue || "").trim().toLowerCase() === sTargetEmail;
                    }
                });
            }

            return new Filter("usr_id", FilterOperator.EQ, "__NO_USER__");
        },

        _applyTableFilters: function () {
            const oSearchFilter = this._buildSearchFilter(this._sSearchQuery);
            const oOwnerFilter = this._buildOwnerFilter();

            const oUserTable = this.byId("idoutstationClaimsTable");
            const oUserBinding = oUserTable && oUserTable.getBinding("items");
            if (oUserBinding) {
                oUserBinding.filter(
                    oSearchFilter
                        ? [new Filter({ and: true, filters: [oOwnerFilter, oSearchFilter] })]
                        : [oOwnerFilter]
                );
            }

            const oHrTable = this.byId("idhrOutstationClaimsTable");
            const oHrBinding = oHrTable && oHrTable.getBinding("items");
            if (oHrBinding) {
                oHrBinding.filter(oSearchFilter ? [oSearchFilter] : []);
            }
        },

        _readEntityByEmail: function (oODataModel, sEntitySet, sEmail) {
            const sNormalizedEmail = String(sEmail || "").trim().toUpperCase();
            if (!sNormalizedEmail) {
                return Promise.resolve({ rows: [], error: "" });
            }

            return new Promise(function (resolve) {
                oODataModel.read(sEntitySet, {
                    filters: [new Filter("USRID_LONG", FilterOperator.EQ, sNormalizedEmail)],
                    success: function (oData) {
                        resolve({ rows: (oData && oData.results) || [], error: "" });
                    },
                    error: function (oError) {
                        resolve({ rows: [], error: extractODataError(oError) });
                    }
                });
            });
        },

        _mapDependants: function (aRows, sFallbackPernr, sFallbackEmail) {
            return (aRows || [])
                .map(function (oRow) {
                    return {
                        pernr: String((oRow && oRow.PERNR) || sFallbackPernr || "").trim(),
                        usr_id: String((oRow && oRow.USRID_LONG) || sFallbackEmail || "").trim(),
                        dependantName: String((oRow && oRow.DEPNAME) || "").trim(),
                        relationshipType: String((oRow && oRow.RELATIONTYPE) || "SELF").trim().toUpperCase(),
                        dob: (oRow && oRow.DOB) || ""
                    };
                })
                .filter(function (oDep) {
                    return Boolean(oDep.dependantName);
                });
        },

        _loadDependants: async function (oOptions) {
            const oODataModel = this._getODataModel();
            const oFormModel = this._getFormModel();
            if (!oODataModel || !oFormModel) {
                return;
            }

            const bIsHr = Boolean(oOptions && oOptions.isHr);
            const sInputEmail = String(
                bIsHr
                    ? ((oOptions && oOptions.usr_id) || oFormModel.getProperty("/outstationRecord/usr_id") || "")
                    : (this._getLaunchpadEmail() || DEFAULT_EMAIL || "")
            ).trim();

            oFormModel.setProperty("/dependants", []);
            if (!sInputEmail) {
                return;
            }

            const oEmpResult = await this._readEntityByEmail(oODataModel, "/ZHR_EMPDETAILSSet", sInputEmail);
            const oEmp = oEmpResult.rows[0] || null;

            if (!oEmp) {
                if (bIsHr) {
                    oFormModel.setProperty("/outstationRecord/pernr", "");
                    oFormModel.setProperty("/outstationRecord/empName", "");
                    oFormModel.setProperty("/outstationRecord/designation", "");
                    MessageBox.error("No email found");
                }
                return;
            }

            const sResolvedPernr = String(oEmp.PERNR || "").trim();
            const sResolvedEmail = String(oEmp.USRID_LONG || sInputEmail).trim();

            if (bIsHr) {
                this._sCurrentPernr = sResolvedPernr;
                oFormModel.setProperty("/outstationRecord/pernr", sResolvedPernr);
                oFormModel.setProperty("/outstationRecord/empName", String(oEmp.ENAME || ""));
                oFormModel.setProperty("/outstationRecord/designation", String(oEmp.DESIGNATION || ""));
                oFormModel.setProperty("/outstationRecord/usr_id", sResolvedEmail);
            } else {
                this._sLoggedInPernr = sResolvedPernr;
                this._sCurrentPernr = sResolvedPernr;
                oFormModel.setProperty("/empName", String(oEmp.ENAME || ""));
                oFormModel.setProperty("/designation", String(oEmp.DESIGNATION || ""));
                oFormModel.setProperty("/outstationRecord/pernr", sResolvedPernr);
                oFormModel.setProperty("/outstationRecord/usr_id", sResolvedEmail);
                this._applyTableFilters();
            }

            const oMedResult = await this._readEntityByEmail(oODataModel, "/ZHR_GetMedSet", sInputEmail);
            const aDependants = this._mapDependants(oMedResult.rows, sResolvedPernr, sInputEmail);

            oFormModel.setProperty("/dependants", aDependants);

            if (!bIsHr) {
                this._aOwnDependants = aDependants;
            } else if (!oOptions || !oOptions.preserveExisting) {
                oFormModel.setProperty("/outstationRecord/dependantName", "");
                oFormModel.setProperty("/outstationRecord/relation", "SELF");
            }
        },

        _getOrLoadDialog: function (sCacheProp, sFragmentName) {
            const oView = this.getView();
            if (!this[sCacheProp]) {
                this[sCacheProp] = Fragment.load({
                    id: oView.getId(),
                    name: sFragmentName,
                    controller: this
                }).then(function (oDialog) {
                    oView.addDependent(oDialog);
                    return oDialog;
                });
            }
            return this[sCacheProp];
        },

        _openOutstationDialog: function (oData, bIsEdit, sEditPath, bForHr) {
            const oFormModel = this._getFormModel();
            if (!oFormModel) {
                return;
            }

            this._bIsEditMode = Boolean(bIsEdit);
            this._sEditPath = this._bIsEditMode ? sEditPath : null;
            this._bIsHrDialog = Boolean(bForHr);

            const oRecord = Object.assign(
                this._createEmptyRecord(this._bIsHrDialog),
                this._bIsEditMode ? (oData || {}) : {}
            );
            oRecord.relation = String(oRecord.relation || "SELF").toUpperCase();

            oFormModel.setProperty("/dependants", this._bIsHrDialog ? [] : (this._aOwnDependants || []));
            oFormModel.setProperty("/outstationRecord", oRecord);

            const sFragment = this._bIsHrDialog
                ? "outstation.medicaloutstation.view.fragments.HrAddOutstationDialog"
                : "outstation.medicaloutstation.view.fragments.AddOutstationDialog";
            const sCacheProp = this._bIsHrDialog ? "_pHrOutstationDialog" : "_pOutstationDialog";
            const sTitle = this._bIsEditMode ? "Edit Out of Station Record" : "Add Out of Station Record";

            this._getOrLoadDialog(sCacheProp, sFragment).then(function (oDialog) {
                oDialog.setTitle(sTitle);
                oDialog.open();

                if (this._bIsHrDialog) {
                    const sHrKey = oRecord.usr_id || oRecord.pernr;
                    if (sHrKey) {
                        this._loadDependants({
                            isHr: true,
                            usr_id: sHrKey,
                            preserveExisting: this._bIsEditMode
                        });
                    }
                }
            }.bind(this));
        },

        onSelectDependant: function (oEvent) {
            const oComboBox = oEvent.getSource();
            const oItem = oEvent.getParameter("selectedItem") || oComboBox.getSelectedItem();
            const oFormModel = this._getFormModel();
            const oContext = oItem && oItem.getBindingContext("form");
            const oDependant = oContext && oContext.getObject();

            if (!oFormModel || !oDependant) {
                return;
            }

            oFormModel.setProperty("/outstationRecord/dependantName", oDependant.dependantName || "");
            oFormModel.setProperty(
                "/outstationRecord/relation",
                String(oDependant.relationshipType || oDependant.relation || "SELF").toUpperCase()
            );

            if (oDependant.pernr) {
                oFormModel.setProperty("/outstationRecord/pernr", String(oDependant.pernr));
            }
            if (oDependant.usr_id) {
                oFormModel.setProperty("/outstationRecord/usr_id", String(oDependant.usr_id));
            }

            oComboBox.close();
        },

        OnAddOutStation: function () {
            this._openOutstationDialog(null, false, null, false);
        },

        onHrAddOutstation: function () {
            this._openOutstationDialog(null, false, null, true);
        },

        onHrRowPress: function (oEvent) {
            const oSource = oEvent.getSource();
            const oContext = (oSource && oSource.getBindingContext("form")) || (oSource && oSource.getBindingContext());
            if (oContext) {
                this._openOutstationDialog(Object.assign({}, oContext.getObject()), true, oContext.getPath(), true);
            }
        },

        _hasOverlappingTrip: function (oCandidate, bIsEdit, sEditPath) {
            const oFormModel = this._getFormModel();
            const aRecords = (oFormModel && oFormModel.getProperty("/outstationRecords")) || [];

            const iNewStart = toDayStartMs(oCandidate.formdate);
            const iNewEnd = toDayStartMs(oCandidate.todate);
            if (isNaN(iNewStart) || isNaN(iNewEnd)) {
                return false;
            }

            const sPernr = String(oCandidate.pernr || "").trim();
            const sUsrId = String(oCandidate.usr_id || "").trim().toLowerCase();
            const sDepName = String(oCandidate.dependantName || "").trim().toLowerCase();

            return aRecords.some(function (oRec, iIndex) {
                if (!oRec) {
                    return false;
                }
                if (bIsEdit && sEditPath && ("/outstationRecords/" + iIndex) === sEditPath) {
                    return false;
                }

                const bSameEmployee = (sPernr && oRec.pernr)
                    ? String(oRec.pernr).trim() === sPernr
                    : Boolean(sUsrId && oRec.usr_id && String(oRec.usr_id).trim().toLowerCase() === sUsrId);

                const bSameDependant = String(oRec.dependantName || "").trim().toLowerCase() === sDepName;
                if (!bSameEmployee || !bSameDependant) {
                    return false;
                }

                const iStart = toDayStartMs(oRec.formdate);
                const iEnd = toDayStartMs(oRec.todate);
                return !isNaN(iStart) && !isNaN(iEnd) && iNewStart <= iEnd && iNewEnd >= iStart;
            });
        },

        _validateRecord: function (oPayload, bIsEdit, sEditPath) {
            if ((this._bIsHrDialog && !oPayload.usr_id && !oPayload.pernr) ||
                !oPayload.dependantName ||
                !oPayload.place ||
                !oPayload.formdate ||
                !oPayload.todate ||
                !oPayload.purposeToVisit) {
                return "Please fill all required fields.";
            }

            const iFromMs = toDayStartMs(oPayload.formdate);
            const iToMs = toDayStartMs(oPayload.todate);
            const iTodayMs = toDayStartMs(new Date());

            if (isNaN(iFromMs) || isNaN(iToMs)) {
                return "Please enter valid From Date and To Date.";
            }
            if (iToMs < iFromMs) {
                return "To Date cannot be before From Date.";
            }
            if (iFromMs < iTodayMs || iToMs < iTodayMs) {
                return "Back dates are not allowed. Dates cannot be before today.";
            }
            if (this._hasOverlappingTrip(oPayload, bIsEdit, sEditPath)) {
                return "This dependant already has an outstation trip on the selected dates.";
            }

            return "";
        },

        onSaveOutstation: function () {
            const oFormModel = this._getFormModel();
            if (!oFormModel) {
                return;
            }

            const oRecord = oFormModel.getProperty("/outstationRecord") || {};
            const sRawHrValue = String(oRecord.usr_id || oRecord.pernr || "").trim();
            const bHrInputIsEmail = sRawHrValue.includes("@");

            const oPayload = {
                pernr: String(
                    this._bIsHrDialog
                        ? (oRecord.pernr || (!bHrInputIsEmail ? sRawHrValue : ""))
                        : (oRecord.pernr || this._sLoggedInPernr || this._sCurrentPernr || "")
                ).trim(),
                usr_id: String(
                    this._bIsHrDialog
                        ? (bHrInputIsEmail ? sRawHrValue : (oRecord.usr_id || ""))
                        : (oRecord.usr_id || this._getLaunchpadEmail() || DEFAULT_EMAIL)
                ).trim(),
                empName: String(
                    oRecord.empName || (!this._bIsHrDialog ? oFormModel.getProperty("/empName") : "")
                ),
                designation: String(
                    oRecord.designation || (!this._bIsHrDialog ? oFormModel.getProperty("/designation") : "")
                ),
                dependantName: String(oRecord.dependantName || ""),
                relation: String(oRecord.relation || "SELF").toUpperCase(),
                formdate: String(oRecord.formdate || ""),
                todate: String(oRecord.todate || ""),
                place: String(oRecord.place || ""),
                purposeToVisit: String(oRecord.purposeToVisit || "")
            };

            const sValidationError = this._validateRecord(oPayload, this._bIsEditMode, this._sEditPath);
            if (sValidationError) {
                MessageBox.error(sValidationError);
                return;
            }

            if (this._bIsEditMode && this._sEditPath) {
                const oExisting = oFormModel.getProperty(this._sEditPath) || {};
                oFormModel.setProperty(this._sEditPath, Object.assign({}, oExisting, oPayload));
                MessageToast.show("Out of station record updated.");
            } else {
                const aRecords = oFormModel.getProperty("/outstationRecords") || [];
                oFormModel.setProperty("/outstationRecords", aRecords.concat([oPayload]));
                MessageToast.show("Out of station record saved.");
            }

            this._applyTableFilters();
            this.onCancelOutstation();
        },

        onCancelOutstation: function () {
            const oFormModel = this._getFormModel();
            if (oFormModel) {
                oFormModel.setProperty("/outstationRecord", this._createEmptyRecord(false));
                oFormModel.setProperty("/dependants", this._aOwnDependants || []);
            }

            this._bIsEditMode = false;
            this._sEditPath = null;
            this._bIsHrDialog = false;

            [this._pOutstationDialog, this._pHrOutstationDialog].forEach(function (pDialog) {
                if (pDialog) {
                    pDialog.then(function (oDialog) {
                        if (oDialog && oDialog.isOpen()) {
                            oDialog.close();
                        }
                    });
                }
            });
        }
    });
});