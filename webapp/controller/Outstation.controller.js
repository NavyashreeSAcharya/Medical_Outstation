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

    return Controller.extend("outstation.medicaloutstation.controller.Outstation", {

        _getEmptyOutstationRecord: function (bForHr) {
            const oFormModel = this.getView && this.getView().getModel("form");
            const sEmail = this._getLaunchpadEmail();

            return {
                pernr: bForHr ? "" : (this._sCurrentPernr || ""),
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

        onInit: function () {
            this._sCurrentPernr = "";
            this._sSearchQuery = "";
            this._bIsHrDialog = false;
            this._bIsEditMode = false;
            this._sEditPath = null;
            this._aOwnDependants = [];
            
            //To get User Role
            (async function () {
                const oComponent = this.getOwnerComponent();
                const oUserModel = oComponent.getModel("user");

                try {
                    const sAppId = oComponent.getManifestEntry("/sap.app/id").replace(/\./g, "/");
                    const sUrl = sap.ui.require.toUrl(sAppId + "/user-api/currentUser");

                    const oResponse = await fetch(sUrl, {
                        credentials: "include"
                    });

                    if (!oResponse.ok) {
                        throw new Error("HTTP " + oResponse.status);
                    }

                    const oData = await oResponse.json();
                    const aScopes = Array.isArray(oData.scopes) ? oData.scopes : [];

                    const bHasUserScope = aScopes.some(function (sScope) {
                        return sScope.endsWith(".OutstationUser");
                    });

                    const bHasHrScope = aScopes.some(function (sScope) {
                        return sScope.endsWith(".OutstationHR");
                    });

                    if (oUserModel) {
                        oUserModel.setData({
                            name: oData.displayName || oData.name || "",
                            OutstationUser: bHasUserScope,
                            OutstationHR: bHasHrScope
                        });
                    }
                } catch (oError) {
                    console.warn("Could not read XSUAA scopes:", oError && oError.message ? oError.message : oError);
                    if (oUserModel) {
                        oUserModel.setData({
                            name: "",
                            OutstationUser: false,
                            OutstationHR: false
                        });
                    }
                }
            }.bind(this))();

            const oFormModel = new JSONModel({
                empName: "",
                designation: "",
                dependants: [],
                outstationRecords: [],
                outstationRecord: this._getEmptyOutstationRecord(false)
            });
            this.getView().setModel(oFormModel, "form");

            this._applyUserFilterToTable();
            this._loadDependantsFromDestinationService();
        },

        _getLaunchpadEmail: function () {
            if (sap.ushell && sap.ushell.Container != undefined) {
                const oUserInfo = sap.ushell.Container.getService("UserInfo");
                if (oUserInfo && oUserInfo.getEmail()) {
                    return oUserInfo.getEmail();
                }
            }
            return DEFAULT_EMAIL;
        },

        onHrPernrChange: function (oEvent) {
    const oInput = oEvent.getSource();
    const sRawValue = String(
        (oEvent.getParameter("value") !== undefined ? oEvent.getParameter("value") : oInput.getValue()) || ""
    ).trim();

    const oFormModel = this.getView().getModel("form");
    const sEmail = sRawValue.toUpperCase();

    if (oFormModel) {
        oFormModel.setProperty("/outstationRecord/usr_id", sRawValue);
        oFormModel.setProperty("/outstationRecord/pernr", "");
        oFormModel.setProperty("/outstationRecord/empName", "");
        oFormModel.setProperty("/outstationRecord/designation", "");
    }

    this._loadHrDependantsForPernr(sEmail);
},

        onSearchOutstation: function (oEvent) {
            const oSource = oEvent && oEvent.getSource && oEvent.getSource();
            let sQuery = "";

            if (oEvent && typeof oEvent.getParameter === "function") {
                sQuery = oEvent.getParameter("query") ?? oEvent.getParameter("value") ?? "";
            }
            if (!sQuery && oSource && typeof oSource.getValue === "function") {
                sQuery = oSource.getValue() || "";
            }

            this._sSearchQuery = String(sQuery).toLowerCase();
            this._applyUserFilterToTable();
        },

        _buildSearchFilter: function (sQuery) {
            if (!sQuery) {
                return null;
            }

            return new Filter({
                and: false,
                filters: [
                    new Filter("pernr", FilterOperator.Contains, sQuery),
                    new Filter("usr_id", FilterOperator.Contains, sQuery),
                    new Filter("empName", FilterOperator.Contains, sQuery),
                    new Filter("designation", FilterOperator.Contains, sQuery),
                    new Filter("dependantName", FilterOperator.Contains, sQuery),
                    new Filter("relation", FilterOperator.Contains, sQuery),
                    new Filter("formdate", FilterOperator.Contains, sQuery),
                    new Filter("todate", FilterOperator.Contains, sQuery),
                    new Filter("place", FilterOperator.Contains, sQuery),
                    new Filter("purposeToVisit", FilterOperator.Contains, sQuery)
                ]
            });
        },

        _applyUserFilterToTable: function () {
            const sTargetPernr = String(this._sCurrentPernr || "").trim();
            const sTargetEmail = (this._getLaunchpadEmail() || DEFAULT_EMAIL).toLowerCase();

            let oOwnerFilter = null;

            if (sTargetPernr) {
                oOwnerFilter = new Filter({
                    path: "pernr",
                    test: function (vValue) {
                        return String(vValue || "").trim() === sTargetPernr;
                    }
                });
            } else if (sTargetEmail) {
                oOwnerFilter = new Filter({
                    path: "usr_id",
                    test: function (vValue) {
                        return String(vValue || "").toLowerCase() === sTargetEmail;
                    }
                });
            } else {
                oOwnerFilter = new Filter("usr_id", FilterOperator.EQ, "__NO_USER__");
            }

            const oSearchFilter = this._buildSearchFilter(this._sSearchQuery);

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

      _readEmployeeByEmailOrPernr: function (oODataModel, sPernr, sEmpEmail, fnCallback) {
    const sEmail = String(sEmpEmail || sPernr || "").trim().toUpperCase();

    if (!sEmail) {
        fnCallback(null, "");
        return;
    }

    oODataModel.read("/ZHR_EMPDETAILSSet", {
        filters: [new Filter("USRID_LONG", FilterOperator.EQ, sEmail)],
        success: function (oData) {
            const aRows = (oData && oData.results) || [];
            fnCallback(aRows[0] || null, "");
        },
        error: function (oError) {
            let sErrMsg = (oError && oError.message) || "";
            try {
                if (oError && oError.responseText) {
                    const oParsed = JSON.parse(oError.responseText);
                    sErrMsg = (oParsed && oParsed.error && oParsed.error.message && oParsed.error.message.value) || sErrMsg;
                }
            } catch (e) {
                // Keep fallback message
            }
            fnCallback(null, String(sErrMsg));
        }
    });
},

_readDependantsByEmailAndPernr: function (oODataModel, sPernr, sEmpEmail, fnCallback) {
    const sEmail = String(sEmpEmail || sPernr || "").trim().toUpperCase();

    if (!sEmail) {
        fnCallback([], "");
        return;
    }

    oODataModel.read("/ZHR_GetMedSet", {
        filters: [new Filter("USRID_LONG", FilterOperator.EQ, sEmail)],
        success: function (oData) {
            const aRows = (oData && oData.results) || [];
            fnCallback(aRows, "");
        },
        error: function (oError) {
            let sErrMsg = (oError && oError.message) || "";
            try {
                if (oError && oError.responseText) {
                    const oParsed = JSON.parse(oError.responseText);
                    sErrMsg = (oParsed && oParsed.error && oParsed.error.message && oParsed.error.message.value) || sErrMsg;
                }
            } catch (e) {
                // Keep fallback message
            }
            fnCallback([], String(sErrMsg));
        }
    });
},
        _loadDependantsFromDestinationService: function () {
            return this._loadDependants({ isHr: false });
        },

        _loadHrDependantsForPernr: function (sRawUsrIdOrPernr, bPreserveExisting) {
            return this._loadDependants({
                isHr: true,
                usr_id: sRawUsrIdOrPernr,
                preserveExisting: !!bPreserveExisting
            });
        },

   _loadDependants: async function (oOptions) {
    const oODataModel = this.getOwnerComponent().getModel() || this.getView().getModel();
    const oFormModel = this.getView().getModel("form");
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

    const sEmailUpper = sInputEmail.toUpperCase();
    let sResolvedPernr = "";

    const oEmpResult = await new Promise((resolve) => {
        this._readEmployeeByEmailOrPernr(oODataModel, "", sEmailUpper, function (oEmp, sErr) {
            resolve({ oEmp: oEmp, sErr: sErr });
        });
    });

    const oEmp = oEmpResult && oEmpResult.oEmp;

    if (!oEmp) {
        if (bIsHr) {
            oFormModel.setProperty("/outstationRecord/pernr", "");
            oFormModel.setProperty("/outstationRecord/empName", "");
            oFormModel.setProperty("/outstationRecord/designation", "");
            MessageBox.error("No email found");
        }
        return;
    }

    sResolvedPernr = String(oEmp.PERNR || "").trim();
    const sResolvedEmail = String(oEmp.USRID_LONG || sInputEmail).trim();

    if (bIsHr) {
        this._sCurrentPernr = sResolvedPernr;
        oFormModel.setProperty("/outstationRecord/pernr", sResolvedPernr);
        oFormModel.setProperty("/outstationRecord/empName", String(oEmp.ENAME || ""));
        oFormModel.setProperty("/outstationRecord/designation", String(oEmp.DESIGNATION || ""));
        oFormModel.setProperty("/outstationRecord/usr_id", sResolvedEmail);
    } else {
        this._sCurrentPernr = sResolvedPernr;
        oFormModel.setProperty("/empName", String(oEmp.ENAME || ""));
        oFormModel.setProperty("/designation", String(oEmp.DESIGNATION || ""));
        oFormModel.setProperty("/outstationRecord/pernr", sResolvedPernr);
        oFormModel.setProperty("/outstationRecord/usr_id", sResolvedEmail);
        this._applyUserFilterToTable();
    }

    const oMedResult = await new Promise((resolve) => {
        this._readDependantsByEmailAndPernr(oODataModel, "", sEmailUpper, function (aRows, sErr) {
            resolve({ aRows: aRows, sErr: sErr });
        });
    });

    const aMedRows = (oMedResult && oMedResult.aRows) || [];

    const aDependants = aMedRows
        .map((oRow) => ({
            pernr: String((oRow && (oRow.Pernr || oRow.PERNR)) || sResolvedPernr).trim(),
            usr_id: String((oRow && (oRow.USRID_LONG || oRow.UsridLong)) || sInputEmail).trim(),
            dependantName: String(
                (oRow && (oRow.DEPNAME || oRow.Depname || oRow.DEPENDENT_NAME || oRow.DependentName)) || ""
            ).trim(),
            relationshipType: String(
                (oRow && (oRow.RELATIONTYPE || oRow.Relationtype || oRow.RELATION)) || "SELF"
            ).trim().toUpperCase(),
            dob: (oRow && (oRow.DOB || oRow.GBDAT)) || ""
        }))
        .filter((oDep) => Boolean(oDep.dependantName));

    oFormModel.setProperty("/dependants", aDependants);

    if (!bIsHr) {
        this._aOwnDependants = aDependants;
    } else if (!oOptions || !oOptions.preserveExisting) {
        oFormModel.setProperty("/outstationRecord/dependantName", "");
        oFormModel.setProperty("/outstationRecord/relation", "SELF");
    }
},
        _openOutstationDialog: function (oData, bIsEdit, sEditPath, bForHr) {
            const oView = this.getView();
            const oFormModel = oView.getModel("form");

            this._bIsEditMode = !!bIsEdit;
            this._sEditPath = bIsEdit ? sEditPath : null;
            this._bIsHrDialog = !!bForHr;

            const oRecord = Object.assign(
                this._getEmptyOutstationRecord(this._bIsHrDialog),
                bIsEdit ? (oData || {}) : {}
            );
            oRecord.relation = String(oRecord.relation || "SELF").toUpperCase();

            if (this._bIsHrDialog) {
                oFormModel.setProperty("/dependants", []);
            } else {
                oFormModel.setProperty("/dependants", this._aOwnDependants || []);
            }

            oFormModel.setProperty("/outstationRecord", oRecord);

            if (this._bIsHrDialog) {
                if (!this._pHrOutstationDialog) {
                    this._pHrOutstationDialog = Fragment.load({
                        id: oView.getId(),
                        name: "outstation.medicaloutstation.view.fragments.HrAddOutstationDialog",
                        controller: this
                    }).then(function (oDialog) {
                        oView.addDependent(oDialog);
                        return oDialog;
                    });
                }

                this._pHrOutstationDialog.then(function (oDialog) {
                    oDialog.setTitle(bIsEdit ? "Edit Out of Station Record" : "Add Out of Station Record");
                    oDialog.open();

                    const sHrKey = oRecord.usr_id || oRecord.pernr;
                    if (sHrKey) {
                        this._loadHrDependantsForPernr(sHrKey, bIsEdit);
                    }
                }.bind(this));
            } else {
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
                    oDialog.setTitle(bIsEdit ? "Edit Out of Station Record" : "Add Out of Station Record");
                    oDialog.open();
                });
            }
        },

        onSelectDependant: function (oEvent) {
            const oComboBox = oEvent.getSource();
            const oItem = oEvent.getParameter("selectedItem") || oComboBox.getSelectedItem();
            const oFormModel = this.getView().getModel("form");

            if (!oFormModel || !oItem) {
                return;
            }

            const oContext = oItem.getBindingContext("form");
            const oDependant = oContext && oContext.getObject();
            if (!oDependant) {
                return;
            }

            const sRelation = String(oDependant.relationshipType || oDependant.relation || "SELF").toUpperCase();

            oFormModel.setProperty("/outstationRecord/dependantName", oDependant.dependantName || "");
            oFormModel.setProperty("/outstationRecord/relation", sRelation);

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

        _hasOverlappingOutstationTrip: function (oCandidate, bIsEdit, sEditPath, oEditingRecord) {
            const oFormModel = this.getView().getModel("form");
            const aItems = ((oFormModel && oFormModel.getProperty("/outstationRecords")) || []).map((oRec) => ({ record: oRec, path: null }));

            ["idoutstationClaimsTable", "idhrOutstationClaimsTable"].forEach((sId) => {
                const oBinding = this.byId(sId) && this.byId(sId).getBinding("items");
                ((oBinding && oBinding.getContexts(0, oBinding.getLength())) || []).forEach((oCtx) => {
                    if (oCtx && oCtx.getObject()) {
                        aItems.push({ record: oCtx.getObject(), path: oCtx.getPath() });
                    }
                });
            });

            const fnToDayMs = (vDate) => {
                const oDate = new Date(vDate);
                oDate.setHours(0, 0, 0, 0);
                return oDate.getTime();
            };

            const iNewStart = fnToDayMs(oCandidate.formdate);
            const iNewEnd = fnToDayMs(oCandidate.todate);
            if (isNaN(iNewStart) || isNaN(iNewEnd)) {
                return false;
            }

            const sPernr = String(oCandidate.pernr || "").trim();
            const sUsrId = String(oCandidate.usr_id || "").trim().toLowerCase();
            const sDepName = String(oCandidate.dependantName || "").trim().toLowerCase();
            const bSameRecord = (oRec) => bIsEdit && oEditingRecord && (
                oRec === oEditingRecord ||
                (String(oRec.pernr || "").trim() === String(oEditingRecord.pernr || "").trim() &&
                    String(oRec.usr_id || "").trim().toLowerCase() === String(oEditingRecord.usr_id || "").trim().toLowerCase() &&
                    String(oRec.dependantName || "").trim().toLowerCase() === String(oEditingRecord.dependantName || "").trim().toLowerCase() &&
                    String(oRec.formdate || "").trim() === String(oEditingRecord.formdate || "").trim() &&
                    String(oRec.todate || "").trim() === String(oEditingRecord.todate || "").trim())
            );

            return aItems.some(({ record: oRec, path: sPath }) => {
                if (!oRec || (bIsEdit && sEditPath && sPath === sEditPath) || bSameRecord(oRec)) {
                    return false;
                }
                const bSameEmployee = sPernr && oRec.pernr
                    ? String(oRec.pernr).trim() === sPernr
                    : (!sUsrId || !oRec.usr_id || String(oRec.usr_id).trim().toLowerCase() === sUsrId);
                if (!bSameEmployee || String(oRec.dependantName || "").trim().toLowerCase() !== sDepName) {
                    return false;
                }
                const iStart = fnToDayMs(oRec.formdate);
                const iEnd = fnToDayMs(oRec.todate);
                return !isNaN(iStart) && !isNaN(iEnd) && iNewStart <= iEnd && iNewEnd >= iStart;
            });
        },

        onSaveOutstation: function () {
            const oFormModel = this.getView().getModel("form");
            const oRecord = oFormModel.getProperty("/outstationRecord") || {};
            const oHrUsrIdInput = this.byId("cboHrEmpPernr");

            const sRawHrInput = String(
                (oHrUsrIdInput && typeof oHrUsrIdInput.getValue === "function" && oHrUsrIdInput.getValue()) ||
                oRecord.usr_id ||
                oRecord.pernr ||
                ""
            ).trim();
            const bHrInputIsEmail = sRawHrInput.includes("@");

            const sUsrId = String(
                this._bIsHrDialog
                    ? (bHrInputIsEmail ? sRawHrInput : (oRecord.usr_id || ""))
                    : (oRecord.usr_id || this._getLaunchpadEmail() || DEFAULT_EMAIL)
            ).trim();

            const sPernr = String(
                this._bIsHrDialog
                    ? (oRecord.pernr || (!bHrInputIsEmail ? sRawHrInput : ""))
                    : (oRecord.pernr || this._sCurrentPernr || "")
            ).trim();

            const sEmpName = String(
                oRecord.empName || (!this._bIsHrDialog ? oFormModel.getProperty("/empName") : "")
            );
            const sDesignation = String(
                oRecord.designation || (!this._bIsHrDialog ? oFormModel.getProperty("/designation") : "")
            );
            const sName = String(oRecord.dependantName || "");
            const sRelation = String(oRecord.relation || "SELF").toUpperCase();
            const sPlace = String(oRecord.place || "");
            const sFromDate = String(oRecord.formdate || "");
            const sToDate = String(oRecord.todate || "");
            const sPurpose = String(oRecord.purposeToVisit || "");

            if ((this._bIsHrDialog && !sUsrId && !sPernr) || !sName || !sPlace || !sFromDate || !sToDate || !sPurpose) {
                MessageBox.error("Please fill all required fields.");
                return;
            }

            const oFromDate = new Date(sFromDate);
            const oToDate = new Date(sToDate);
            const oToday = new Date();

            oFromDate.setHours(0, 0, 0, 0);
            oToDate.setHours(0, 0, 0, 0);
            oToday.setHours(0, 0, 0, 0);

            if (isNaN(oFromDate.getTime()) || isNaN(oToDate.getTime())) {
                MessageBox.error("Please enter valid From Date and To Date.");
                return;
            }

            if (oToDate < oFromDate) {
                MessageBox.error("To Date cannot be before From Date.");
                return;
            }

            if (oFromDate < oToday || oToDate < oToday) {
                MessageBox.error("Back dates are not allowed. Dates cannot be before today.");
                return;
            }

            const oExistingRecord = (this._bIsEditMode && this._sEditPath)
                ? (oFormModel.getProperty(this._sEditPath) || null)
                : null;

            if (this._hasOverlappingOutstationTrip(
                { pernr: sPernr, usr_id: sUsrId, dependantName: sName, formdate: sFromDate, todate: sToDate },
                this._bIsEditMode,
                this._sEditPath,
                oExistingRecord
            )) {
                MessageBox.error("This dependant already has an outstation trip on the selected dates.");
                return;
            }

            const oPayload = {
                pernr: sPernr,
                usr_id: sUsrId,
                empName: sEmpName,
                designation: sDesignation,
                dependantName: sName,
                relation: sRelation,
                formdate: sFromDate,
                todate: sToDate,
                place: sPlace,
                purposeToVisit: sPurpose
            };

            if (this._bIsEditMode && this._sEditPath) {
                const oExisting = oFormModel.getProperty(this._sEditPath) || {};
                oFormModel.setProperty(this._sEditPath, Object.assign({}, oExisting, oPayload));
                MessageToast.show("Out of station record updated.");
            } else {
                const aRecords = oFormModel.getProperty("/outstationRecords") || [];
                aRecords.push(oPayload);
                oFormModel.setProperty("/outstationRecords", aRecords);
                MessageToast.show("Out of station record saved.");
            }

            this._applyUserFilterToTable();
            this.onCancelOutstation();
        },

        onCancelOutstation: function () {
            const oFormModel = this.getView().getModel("form");
            oFormModel.setProperty("/outstationRecord", this._getEmptyOutstationRecord(false));
            oFormModel.setProperty("/dependants", this._aOwnDependants || []);
            this._bIsEditMode = false;
            this._sEditPath = null;
            this._bIsHrDialog = false;

            if (this._pOutstationDialog) {
                this._pOutstationDialog.then(function (oDialog) {
                    if (oDialog.isOpen()) {
                        oDialog.close();
                    }
                });
            }
            if (this._pHrOutstationDialog) {
                this._pHrOutstationDialog.then(function (oDialog) {
                    if (oDialog.isOpen()) {
                        oDialog.close();
                    }
                });
            }
        }
    });
});