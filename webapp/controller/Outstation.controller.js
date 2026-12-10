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
            if (bForHr) {
                return {
                    pernr: "",
                    usr_id: "",
                    empName: "",
                    designation: "",
                    dependantName: "",
                    relation: "Self",
                    formdate: "",
                    todate: "",
                    place: "",
                    purposeToVisit: ""
                };
            }

            const oFormModel = this.getView && this.getView().getModel("form");
            const sEmail = this._getLaunchpadEmail() || DEFAULT_EMAIL;
            return {
                pernr: this._sCurrentPernr || "",
                usr_id: sEmail,
                empName: (oFormModel && oFormModel.getProperty("/empName")) || "",
                designation: (oFormModel && oFormModel.getProperty("/designation")) || "",
                dependantName: "",
                relation: "Self",
                formdate: "",
                todate: "",
                place: "",
                purposeToVisit: ""
            };
        },

        _toTitleCaseRelation: function (vRelation) {
            const sValue = String(vRelation || "");
            if (!sValue) {
                return "";
            }
            return sValue.charAt(0).toUpperCase() + sValue.slice(1).toLowerCase();
        },

        _parseLocalDate: function (vDate) {
            if (!vDate) {
                return null;
            }
            if (vDate instanceof Date) {
                return isNaN(vDate.getTime())
                    ? null
                    : new Date(vDate.getFullYear(), vDate.getMonth(), vDate.getDate());
            }
            const sValue = String(vDate);
            const aParts = sValue.split("-");
            if (aParts.length === 3) {
                const iYear = Number(aParts[0]);
                const iMonth = Number(aParts[1]) - 1;
                const iDay = Number(aParts[2]);
                const oDate = new Date(iYear, iMonth, iDay);
                return isNaN(oDate.getTime()) ? null : oDate;
            }
            const oParsed = new Date(sValue);
            return isNaN(oParsed.getTime())
                ? null
                : new Date(oParsed.getFullYear(), oParsed.getMonth(), oParsed.getDate());
        },

        onInit: function () {
            this._sCurrentPernr = "";
            this._sSearchQuery = "";
            this._bIsHrDialog = false;
            this._bIsEditMode = false;
            this._sEditPath = null;
            this._aOwnDependants = [];
            this._aCachedEmpRows = null;
            this._aCachedMedRows = null;

            const oFormModel = new JSONModel({
                empName: "",
                designation: "",
                dependants: [],
                hrPernrSuggestions: [],
                outstationRecords: [],
                outstationRecord: this._getEmptyOutstationRecord(false)
            });
            this.getView().setModel(oFormModel, "form");

            this._applyUserFilterToTable();
            this._loadDependantsFromDestinationService();
        },

        _getLaunchpadEmail: function () {
            let sEmail = DEFAULT_EMAIL;
            try {
                if (window.sap && sap.ushell && sap.ushell.Container) {
                    const oUserInfo = sap.ushell.Container.getService("UserInfo");
                    const sLaunchpadEmail = oUserInfo && oUserInfo.getEmail && oUserInfo.getEmail();
                    if (sLaunchpadEmail) {
                        sEmail = sLaunchpadEmail;
                    }
                }
            } catch (oErr) {
                // Keep DEFAULT_EMAIL outside Launchpad
            }
            return sEmail;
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
            const sTargetPernr = this._sCurrentPernr;
            const sTargetEmail = (this._getLaunchpadEmail() || DEFAULT_EMAIL).toLowerCase();

            let oOwnerFilter = null;

            if (sTargetPernr) {
                oOwnerFilter = new Filter({
                    path: "pernr",
                    test: function (vValue) {
                        return String(vValue || "") === String(sTargetPernr);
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

        _readSet: function (oModel, sPath, sFilterField, sValue) {
            const bHasFilter = !!(sFilterField && sValue !== undefined && sValue !== null && String(sValue) !== "");
            const aFilters = bHasFilter ? [new Filter(sFilterField, FilterOperator.EQ, sValue)] : [];
            const mUrlParams = bHasFilter ? { [sFilterField]: sValue } : { "$top": "500" };

            return new Promise(function (resolve, reject) {
                oModel.read(sPath, {
                    filters: aFilters,
                    urlParameters: mUrlParams,
                    success: function (oData) {
                        resolve((oData && oData.results) || []);
                    },
                    error: function () {
                        oModel.read(sPath, {
                            filters: aFilters,
                            success: function (oData) {
                                resolve((oData && oData.results) || []);
                            },
                            error: reject
                        });
                    }
                });
            });
        },

        _loadDependantsFromDestinationService: async function () {
            const oODataModel = this.getOwnerComponent().getModel() || this.getView().getModel();
            const oFormModel = this.getView().getModel("form");

            if (!oODataModel || !oFormModel) {
                return;
            }

            const sEmail = this._getLaunchpadEmail() || DEFAULT_EMAIL;
            const sUpperEmail = sEmail.toUpperCase();

            let sPernr = "";
            let sEmpName = "";
            let sDesignation = "";

            try {
                const aEmployees = await this._readSet(oODataModel, "/ZHR_EMPDETAILSSet", "USRID_LONG", sUpperEmail);
                const oEmp = aEmployees[0];
                if (oEmp) {
                    sEmpName = String(oEmp.ENAME || "");
                    sDesignation = String(oEmp.DESIGNATION || "");

                    oFormModel.setProperty("/empName", sEmpName);
                    oFormModel.setProperty("/designation", sDesignation);
                    oFormModel.setProperty("/outstationRecord/empName", sEmpName);
                    oFormModel.setProperty("/outstationRecord/designation", sDesignation);

                    if (oEmp.PERNR) {
                        sPernr = String(oEmp.PERNR);
                        this._sCurrentPernr = sPernr;
                        oFormModel.setProperty("/outstationRecord/pernr", sPernr);
                        oFormModel.setProperty("/outstationRecord/usr_id", sEmail);
                        this._applyUserFilterToTable();
                    }
                }
            } catch (oErr) {
                console.error("Failed reading /ZHR_EMPDETAILSSet:", oErr);
            }

            try {
                const aMedRows = await this._readSet(oODataModel, "/ZHR_GetMedSet", "USRID_LONG", sUpperEmail);

                const aMappedDependants = aMedRows
                    .filter(function (oRow) {
                        const sRowPernr = String(oRow.Pernr || oRow.PERNR || "");
                        const sRowUsr = String(oRow.USRID_LONG || "").toLowerCase();
                        return (sPernr && sRowPernr === sPernr) || sRowUsr === sEmail.toLowerCase();
                    })
                    .map(function (oRow) {
                        const sRelation = this._toTitleCaseRelation(
                            oRow.RELATIONTYPE ||
                            oRow.RELAT_TEXT ||
                            oRow.RELAT ||
                            oRow.RELATION ||
                            ""
                        );

                        return {
                            pernr: String(oRow.Pernr || oRow.PERNR || sPernr || ""),
                            usr_id: String(oRow.USRID_LONG || sEmail),
                            dependantName: String(oRow.DEPNAME || ""),
                            relationshipType: sRelation,
                            dob: oRow.DOB || oRow.GBDAT || ""
                        };
                    }.bind(this));

                this._aOwnDependants = aMappedDependants;
                oFormModel.setProperty("/dependants", aMappedDependants);

                if (aMappedDependants.length > 0) {
                    const oFirst = aMappedDependants[0];
                    oFormModel.setProperty("/outstationRecord/pernr", oFirst.pernr || sPernr);
                    oFormModel.setProperty("/outstationRecord/usr_id", oFirst.usr_id || sEmail);
                    oFormModel.setProperty("/outstationRecord/empName", sEmpName);
                    oFormModel.setProperty("/outstationRecord/designation", sDesignation);
                    oFormModel.setProperty("/outstationRecord/dependantName", oFirst.dependantName);
                    oFormModel.setProperty("/outstationRecord/relation", oFirst.relationshipType || "Self");
                }
            } catch (oErr) {
                console.error("Failed reading /ZHR_GetMedSet:", oErr);
            }
        },

        _ensureHrDirectoryCache: async function (oODataModel) {
            if (!Array.isArray(this._aCachedEmpRows) || this._aCachedEmpRows.length === 0) {
                try {
                    this._aCachedEmpRows = await this._readSet(oODataModel, "/ZHR_EMPDETAILSSet");
                } catch (oErr) {
                    this._aCachedEmpRows = [];
                }
            }
            if (!Array.isArray(this._aCachedMedRows) || this._aCachedMedRows.length === 0) {
                try {
                    this._aCachedMedRows = await this._readSet(oODataModel, "/ZHR_GetMedSet");
                } catch (oErr) {
                    this._aCachedMedRows = [];
                }
            }
        },

        _readEmployeeByPernr: async function (oODataModel, sPernr) {
            if (!sPernr) {
                return null;
            }
            try {
                const aRows = await this._readSet(oODataModel, "/ZHR_EMPDETAILSSet", "PERNR", sPernr);
                return aRows.find(function (oItem) {
                    return String(oItem.PERNR || "") === String(sPernr);
                }) || aRows[0] || null;
            } catch (oErr) {
                return null;
            }
        },

        _readDependantsByPernr: async function (oODataModel, sPernr, sEmpEmail) {
            if (sPernr) {
                try {
                    const aRows = await this._readSet(oODataModel, "/ZHR_GetMedSet", "PERNR", sPernr);
                    if (Array.isArray(aRows) && aRows.length > 0) {
                        return aRows;
                    }
                } catch (oErr) {
                    // Fallback to email lookup
                }
            }
            if (sEmpEmail) {
                try {
                    const aRows = await this._readSet(oODataModel, "/ZHR_GetMedSet", "USRID_LONG", sEmpEmail.toUpperCase());
                    if (Array.isArray(aRows) && aRows.length > 0) {
                        return aRows;
                    }
                } catch (oErr) {
                    // Ignore
                }
            }
            return [];
        },

        _loadHrDependantsForPernr: async function (sRawPernr) {
            const oODataModel = this.getOwnerComponent().getModel() || this.getView().getModel();
            const oFormModel = this.getView().getModel("form");
            if (!oODataModel || !oFormModel) {
                return;
            }

            const sSelectedPernr = String(sRawPernr || "");
            await this._ensureHrDirectoryCache(oODataModel);

            const mPernrMap = new Map();

            (this._aCachedEmpRows || []).forEach(function (oEmp) {
                const sPernr = String(oEmp.PERNR || "");
                if (!sPernr) {
                    return;
                }
                mPernrMap.set(sPernr, {
                    pernr: sPernr,
                    empName: String(oEmp.ENAME || ""),
                    designation: String(oEmp.DESIGNATION || ""),
                    usr_id: String(oEmp.USRID_LONG || "")
                });
            });

            (this._aCachedMedRows || []).forEach(function (oRow) {
                const sPernr = String(oRow.Pernr || oRow.PERNR || "");
                if (!sPernr) {
                    return;
                }
                const sEmail = String(oRow.USRID_LONG || "");
                if (!mPernrMap.has(sPernr)) {
                    mPernrMap.set(sPernr, {
                        pernr: sPernr,
                        empName: "",
                        designation: "",
                        usr_id: sEmail
                    });
                } else if (!mPernrMap.get(sPernr).usr_id && sEmail) {
                    mPernrMap.get(sPernr).usr_id = sEmail;
                }
            });

            if (this._sCurrentPernr && !mPernrMap.has(this._sCurrentPernr)) {
                mPernrMap.set(this._sCurrentPernr, {
                    pernr: this._sCurrentPernr,
                    empName: String(oFormModel.getProperty("/empName") || ""),
                    designation: String(oFormModel.getProperty("/designation") || ""),
                    usr_id: this._getLaunchpadEmail() || DEFAULT_EMAIL
                });
            }

            oFormModel.setProperty("/hrPernrSuggestions", Array.from(mPernrMap.values()));

            if (!sSelectedPernr) {
                oFormModel.setProperty("/dependants", []);
                oFormModel.setProperty("/outstationRecord/empName", "");
                oFormModel.setProperty("/outstationRecord/designation", "");
                oFormModel.setProperty("/outstationRecord/usr_id", "");
                oFormModel.setProperty("/outstationRecord/dependantName", "");
                oFormModel.setProperty("/outstationRecord/relation", "Self");
                return;
            }

            let oEmpInfo = mPernrMap.get(sSelectedPernr);
            if (!oEmpInfo || (!oEmpInfo.empName && !oEmpInfo.usr_id)) {
                const oFetchedEmp = await this._readEmployeeByPernr(oODataModel, sSelectedPernr);
                if (oFetchedEmp) {
                    oEmpInfo = {
                        pernr: String(oFetchedEmp.PERNR || sSelectedPernr),
                        empName: String(oFetchedEmp.ENAME || ""),
                        designation: String(oFetchedEmp.DESIGNATION || ""),
                        usr_id: String(oFetchedEmp.USRID_LONG || "")
                    };
                }
            }

            const sTargetEmail = String((oEmpInfo && oEmpInfo.usr_id) || "");
            const sTargetEmailLower = sTargetEmail.toLowerCase();

            if (oEmpInfo && oEmpInfo.empName) {
                oFormModel.setProperty("/outstationRecord/empName", oEmpInfo.empName);
            }
            if (oEmpInfo && oEmpInfo.designation) {
                oFormModel.setProperty("/outstationRecord/designation", oEmpInfo.designation);
            }
            oFormModel.setProperty("/outstationRecord/usr_id", sTargetEmail);

            let aSourceMedRows = (this._aCachedMedRows || []).filter(function (oRow) {
                const sRowPernr = String(oRow.Pernr || oRow.PERNR || "");
                const sRowEmail = String(oRow.USRID_LONG || "").toLowerCase();
                return (sRowPernr && sRowPernr === sSelectedPernr) ||
                    (!sRowPernr && sTargetEmailLower && sRowEmail === sTargetEmailLower);
            });

            if (aSourceMedRows.length === 0) {
                aSourceMedRows = await this._readDependantsByPernr(oODataModel, sSelectedPernr, sTargetEmail);
            }

            const aMappedDependants = aSourceMedRows
                .filter(function (oRow) {
                    const sRowPernr = String(oRow.Pernr || oRow.PERNR || "");
                    const sRowEmail = String(oRow.USRID_LONG || "").toLowerCase();
                    if (sRowPernr) {
                        return sRowPernr === sSelectedPernr;
                    }
                    if (sTargetEmailLower && sRowEmail) {
                        return sRowEmail === sTargetEmailLower;
                    }
                    return false;
                })
                .map(function (oRow) {
                    const sRelation = this._toTitleCaseRelation(
                        oRow.RELATIONTYPE ||
                        oRow.RELAT_TEXT ||
                        oRow.RELAT ||
                        oRow.RELATION ||
                        ""
                    );

                    return {
                        pernr: String(oRow.Pernr || oRow.PERNR || sSelectedPernr),
                        usr_id: String(oRow.USRID_LONG || sTargetEmail || ""),
                        dependantName: String(oRow.DEPNAME || ""),
                        relationshipType: sRelation,
                        dob: oRow.DOB || oRow.GBDAT || ""
                    };
                }.bind(this))
                .filter(function (oDep) {
                    return !!oDep.dependantName;
                });

            oFormModel.setProperty("/dependants", aMappedDependants);

            if (aMappedDependants.length > 0) {
                const oFirst = aMappedDependants[0];
                oFormModel.setProperty("/outstationRecord/usr_id", oFirst.usr_id || sTargetEmail);
                oFormModel.setProperty("/outstationRecord/dependantName", oFirst.dependantName);
                oFormModel.setProperty("/outstationRecord/relation", oFirst.relationshipType || "Self");
            } else {
                oFormModel.setProperty("/outstationRecord/dependantName", "");
                oFormModel.setProperty("/outstationRecord/relation", "Self");
            }
        },

        onHrPernrSelect: function (oEvent) {
            const oCombo = oEvent && oEvent.getSource && oEvent.getSource();
            const oItem = (oEvent && typeof oEvent.getParameter === "function" && oEvent.getParameter("selectedItem")) ||
                (oCombo && oCombo.getSelectedItem && oCombo.getSelectedItem());

            const sInputText =
                (oCombo && typeof oCombo.getValue === "function" && oCombo.getValue()) ||
                (oEvent && typeof oEvent.getParameter === "function" && oEvent.getParameter("value")) ||
                "";

            let sPernrValue = String(sInputText);
            let sEmpNameFromItem = "";

            if (oItem) {
                const oCtx = oItem.getBindingContext("form");
                const oObj = oCtx && oCtx.getObject();
                if (!sPernrValue) {
                    sPernrValue = String((oObj && oObj.pernr) || oItem.getKey() || oItem.getText() || "");
                }
                sEmpNameFromItem = String((oObj && oObj.empName) || oItem.getAdditionalText() || "");
            }

            const oFormModel = this.getView().getModel("form");
            if (oFormModel) {
                oFormModel.setProperty("/outstationRecord/pernr", sPernrValue);
                if (sEmpNameFromItem) {
                    oFormModel.setProperty("/outstationRecord/empName", sEmpNameFromItem);
                }
            }

            this._loadHrDependantsForPernr(sPernrValue);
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
            oRecord.relation = this._toTitleCaseRelation(oRecord.relation) || "Self";

            if (this._bIsHrDialog) {
                oFormModel.setProperty("/dependants", []);
                oFormModel.setProperty("/hrPernrSuggestions", []);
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
                    this._loadHrDependantsForPernr(oRecord.pernr || "");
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

            const sRelation = this._toTitleCaseRelation(oDependant.relationshipType || oDependant.relation || "");

            oFormModel.setProperty("/outstationRecord/dependantName", oDependant.dependantName || "");
            oFormModel.setProperty("/outstationRecord/relation", sRelation);

            if (!this._bIsHrDialog && oDependant.pernr) {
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
            const oContext = oEvent.getSource().getBindingContext("form");
            if (oContext) {
                this._openOutstationDialog(Object.assign({}, oContext.getObject()), true, oContext.getPath(), true);
            }
        },

        onSaveOutstation: function () {
            const oFormModel = this.getView().getModel("form");
            const oRecord = oFormModel.getProperty("/outstationRecord") || {};
            const oHrPernrCombo = this.byId("cboHrEmpPernr");

            const sRawHrPernr =
                (oHrPernrCombo && typeof oHrPernrCombo.getValue === "function" && oHrPernrCombo.getValue()) ||
                String(oRecord.pernr || "");

            const sPernr = this._bIsHrDialog
                ? sRawHrPernr
                : String(oRecord.pernr || this._sCurrentPernr || "");

            const sUsrId = String(
                oRecord.usr_id || (!this._bIsHrDialog ? (this._getLaunchpadEmail() || DEFAULT_EMAIL) : "")
            );
            const sEmpName = String(
                oRecord.empName || (!this._bIsHrDialog ? oFormModel.getProperty("/empName") : "")
            );
            const sDesignation = String(
                oRecord.designation || (!this._bIsHrDialog ? oFormModel.getProperty("/designation") : "")
            );
            const sName = String(oRecord.dependantName || "");
            const sRelation = this._toTitleCaseRelation(oRecord.relation || "Self") || "Self";
            const sPlace = String(oRecord.place || "");
            const sFromDate = String(oRecord.formdate || "");
            const sToDate = String(oRecord.todate || "");
            const sPurpose = String(oRecord.purposeToVisit || "");

            if ((this._bIsHrDialog && !sPernr) || !sName || !sPlace || !sFromDate || !sToDate || !sPurpose) {
                MessageBox.error("Please fill all required fields.");
                return;
            }

            const oFromDate = this._parseLocalDate(sFromDate);
            const oToDate = this._parseLocalDate(sToDate);
            const oNow = new Date();
            const oToday = new Date(oNow.getFullYear(), oNow.getMonth(), oNow.getDate());

            if (!oFromDate || !oToDate) {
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
            oFormModel.setProperty("/hrPernrSuggestions", []);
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